package com.example.portal;

import com.example.portal.service.TokenRevocationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import javax.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class PortalSessionHardeningTest {

    private static final String ALLOWED_ORIGIN = "http://localhost:5175";
    private static final String COOKIE = "PORTAL_TOKEN";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private TokenRevocationService tokenRevocationService;

    @Test
    void foreignOriginIsRejectedWith403() throws Exception {
        mockMvc.perform(post("/portal/session/logout")
                        .header(HttpHeaders.ORIGIN, "http://evil.example")
                        .cookie(new Cookie(COOKIE, "token-abc")))
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.message").value("Invalid origin"));
    }

    @Test
    void loginIsOriginCheckedToo() throws Exception {
        mockMvc.perform(post("/portal/session/login")
                        .header(HttpHeaders.ORIGIN, "http://evil.example")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serverId\":\"US400CND\",\"username\":\"USER1\",\"password\":\"secret\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void allowedOriginPasses() throws Exception {
        mockMvc.perform(post("/portal/session/logout")
                        .header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
                        .cookie(new Cookie(COOKIE, "token-abc")))
                .andExpect(status().isNoContent());
    }

    @Test
    void refererIsUsedWhenOriginIsMissing() throws Exception {
        mockMvc.perform(post("/portal/session/logout")
                        .header(HttpHeaders.REFERER, ALLOWED_ORIGIN + "/dashboard")
                        .cookie(new Cookie(COOKIE, "token-abc")))
                .andExpect(status().isNoContent());
    }

    @Test
    void foreignRefererIsRejectedWhenOriginIsMissing() throws Exception {
        mockMvc.perform(post("/portal/session/logout")
                        .header(HttpHeaders.REFERER, "http://evil.example/dashboard")
                        .cookie(new Cookie(COOKIE, "token-abc")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void getRequestsAreNotBlockedByTheOriginFilter() throws Exception {
        // GET/HEAD are exempt from the CSRF origin check; the request reaches
        // the controller and fails on the missing session cookie instead.
        mockMvc.perform(get("/portal/session/me")
                        .header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void securityHeadersArePresentAndPortalResponsesAreNotCached() throws Exception {
        mockMvc.perform(get("/portal/session/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Referrer-Policy", "same-origin"))
                .andExpect(header().string("Content-Security-Policy",
                        "default-src 'self'; frame-ancestors 'none'"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"));
    }

    @Test
    void oldCookiesAreUnauthorizedAfterLogout() throws Exception {
        String token = jwt("jti-" + System.nanoTime(), Instant.now().getEpochSecond() + 1800);
        String refresh = jwt("jti-refresh-" + System.nanoTime(), Instant.now().getEpochSecond() + 604800);

        mockMvc.perform(post("/portal/session/logout")
                        .header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
                        .cookie(new Cookie(COOKIE, token), new Cookie("PORTAL_REFRESH", refresh)))
                .andExpect(status().isNoContent())
                .andExpect(cookie().value(COOKIE, ""))
                .andExpect(cookie().maxAge(COOKIE, 0))
                .andExpect(cookie().value("PORTAL_REFRESH", ""))
                .andExpect(cookie().maxAge("PORTAL_REFRESH", 0));

        // The JWTs are still unexpired, but both jtis are revoked locally.
        assertThat(tokenRevocationService.isRevoked(token)).isTrue();
        assertThat(tokenRevocationService.isRevoked(refresh)).isTrue();

        mockMvc.perform(get("/portal/session/me").cookie(new Cookie(COOKIE, token)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    private String jwt(String jti, long exp) {
        String header = base64Url("{\"alg\":\"none\",\"typ\":\"JWT\"}");
        String payload = base64Url("{\"jti\":\"" + jti + "\",\"exp\":" + exp + ",\"sub\":\"USER1\"}");
        return header + "." + payload + ".";
    }

    private String base64Url(String value) {
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }
}
