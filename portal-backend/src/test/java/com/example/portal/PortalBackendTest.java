package com.example.portal;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.match.MockRestRequestMatchers;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.client.RestTemplate;

import javax.servlet.http.Cookie;

import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class PortalBackendTest {

    private static final String LOGIN_URL = "http://localhost:8080/api/v1/user/auth/login";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private RestTemplate restTemplate;

    private MockRestServiceServer upstream;

    @BeforeEach
    void bindUpstream() {
        upstream = MockRestServiceServer.bindTo(restTemplate).build();
    }

    @AfterEach
    void verifyUpstream() {
        upstream.verify();
    }

    @Test
    void loginWritesHttpOnlyCookieAndReturnsSessionInfo() throws Exception {
        upstream.expect(requestTo(LOGIN_URL))
                .andExpect(method(HttpMethod.POST))
                .andExpect(MockRestRequestMatchers.content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(MockRestRequestMatchers.jsonPath("$.serverId").value("US400CND"))
                .andExpect(MockRestRequestMatchers.jsonPath("$.username").value("USER1"))
                .andRespond(withSuccess(
                        "{\"access_token\":\"token-abc\",\"expires_in\":900,"
                                + "\"username\":\"USER1\",\"serverId\":\"US400CND\",\"scope\":\"ibmi.read\"}",
                        MediaType.APPLICATION_JSON));

        mockMvc.perform(post("/portal/session/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serverId\":\"US400CND\",\"username\":\"USER1\",\"password\":\"secret\"}"))
                .andExpect(status().isOk())
                .andExpect(cookie().exists("PORTAL_TOKEN"))
                .andExpect(cookie().httpOnly("PORTAL_TOKEN", true))
                .andExpect(cookie().value("PORTAL_TOKEN", "token-abc"))
                .andExpect(cookie().maxAge("PORTAL_TOKEN", 900))
                .andExpect(jsonPath("$.username").value("USER1"))
                .andExpect(jsonPath("$.serverId").value("US400CND"))
                .andExpect(jsonPath("$.scope").value("ibmi.read"))
                .andExpect(jsonPath("$.expiresIn").value(900))
                .andExpect(jsonPath("$.accessToken").doesNotExist())
                .andExpect(jsonPath("$.access_token").doesNotExist());
    }

    @Test
    void proxyForwardsBearerTokenFromCookie() throws Exception {
        upstream.expect(requestTo("http://localhost:8080/api/v1/servers/US400CND/ibmi/libraries"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer token-abc"))
                .andRespond(withSuccess("{\"code\":\"OK\",\"data\":[\"QGPL\"]}", MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/portal/servers/US400CND/ibmi/libraries")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.data[0]").value("QGPL"));
    }

    @Test
    void pagedProxyForwardsPageAndSize() throws Exception {
        upstream.expect(requestTo("http://localhost:8080/api/v1/servers/US400CND/orders?page=1&size=5"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer token-abc"))
                .andRespond(withSuccess("{\"code\":\"OK\",\"data\":{\"total\":0}}", MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/portal/servers/US400CND/orders?page=1&size=5")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(0));
    }

    @Test
    void missingCookieReturnsUnauthorized() throws Exception {
        mockMvc.perform(get("/portal/session/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.message").value("未登录"))
                .andExpect(jsonPath("$.traceId").isNotEmpty());
    }

    @Test
    void upstreamErrorIsPassedThrough() throws Exception {
        upstream.expect(requestTo("http://localhost:8080/api/v1/user/auth/me"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"code\":\"TOKEN_EXPIRED\",\"message\":\"token 已过期\"}"));

        mockMvc.perform(get("/portal/session/me").cookie(new Cookie("PORTAL_TOKEN", "expired")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("TOKEN_EXPIRED"))
                .andExpect(jsonPath("$.message").value("token 已过期"));
    }

    @Test
    void loginFailureIsPassedThroughWithoutCookie() throws Exception {
        upstream.expect(requestTo(LOGIN_URL))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"code\":\"INVALID_CREDENTIALS\",\"message\":\"用户名或密码不正确\"}"));

        mockMvc.perform(post("/portal/session/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serverId\":\"US400CND\",\"username\":\"USER1\",\"password\":\"wrong\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(cookie().doesNotExist("PORTAL_TOKEN"))
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"))
                .andExpect(jsonPath("$.message").value("用户名或密码不正确"));
    }

    @Test
    void passwordBodyIsForwardedUnchanged() throws Exception {
        String body = "{\"currentPassword\":\"old-pass\",\"newPassword\":\"new-pass\",\"confirmPassword\":\"new-pass\"}";
        upstream.expect(requestTo("http://localhost:8080/api/v1/user/auth/password"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer token-abc"))
                .andExpect(MockRestRequestMatchers.content().string(body))
                .andRespond(withSuccess("{\"code\":\"OK\",\"data\":{\"message\":\"密码已修改\"}}",
                        MediaType.APPLICATION_JSON));

        mockMvc.perform(post("/portal/password")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.message").value("密码已修改"));
    }

    @Test
    void logoutClearsCookie() throws Exception {
        mockMvc.perform(post("/portal/session/logout").cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isNoContent())
                .andExpect(cookie().value("PORTAL_TOKEN", ""))
                .andExpect(cookie().maxAge("PORTAL_TOKEN", 0));
    }

    @Test
    void serversArePublic() throws Exception {
        upstream.expect(requestTo("http://localhost:8080/api/v1/admin/auth/servers"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(
                        "{\"code\":\"OK\",\"data\":[{\"serverId\":\"US400CND\",\"description\":\"mock\"}]}",
                        MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/portal/servers"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].serverId").value("US400CND"));
    }
}
