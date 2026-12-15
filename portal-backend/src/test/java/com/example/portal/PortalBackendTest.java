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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.match.MockRestRequestMatchers;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.client.RestTemplate;

import javax.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;

import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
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
                                + "\"refresh_token\":\"refresh-abc\",\"refresh_expires_in\":604800,"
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
                .andExpect(cookie().exists("PORTAL_REFRESH"))
                .andExpect(cookie().httpOnly("PORTAL_REFRESH", true))
                .andExpect(cookie().value("PORTAL_REFRESH", "refresh-abc"))
                .andExpect(cookie().maxAge("PORTAL_REFRESH", 604800))
                .andExpect(cookie().path("PORTAL_REFRESH", "/portal"))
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
    void slidingRenewalRewritesCookieAndReportsNewExpiry() throws Exception {
        String token = jwt("jti-renew-" + System.nanoTime(), Instant.now().getEpochSecond() + 300);
        String refresh = jwt("jti-refresh-" + System.nanoTime(), Instant.now().getEpochSecond() + 604800);

        upstream.expect(requestTo("http://localhost:8080/api/v1/user/auth/refresh-token"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + refresh))
                .andRespond(withSuccess(
                        "{\"access_token\":\"token-renewed\",\"expires_in\":900,"
                                + "\"refresh_token\":\"refresh-renewed\",\"refresh_expires_in\":604800}",
                        MediaType.APPLICATION_JSON));
        // The renewed cookie is written to the response; the current request still
        // travels upstream with the token it arrived with.
        upstream.expect(requestTo("http://localhost:8080/api/v1/servers/US400CND/ibmi/libraries"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andRespond(withSuccess("{\"code\":\"OK\",\"data\":[\"QGPL\"]}", MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/portal/servers/US400CND/ibmi/libraries")
                        .cookie(new Cookie("PORTAL_TOKEN", token), new Cookie("PORTAL_REFRESH", refresh)))
                .andExpect(status().isOk())
                .andExpect(cookie().value("PORTAL_TOKEN", "token-renewed"))
                .andExpect(cookie().maxAge("PORTAL_TOKEN", 900))
                .andExpect(cookie().value("PORTAL_REFRESH", "refresh-renewed"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                        .string("X-Session-Expires-In", "900"))
                .andExpect(jsonPath("$.data[0]").value("QGPL"));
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
                .andExpect(cookie().doesNotExist("PORTAL_REFRESH"))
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
    void logoutClearsBothCookies() throws Exception {
        mockMvc.perform(post("/portal/session/logout")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc"),
                                new Cookie("PORTAL_REFRESH", "refresh-abc")))
                .andExpect(status().isNoContent())
                .andExpect(cookie().value("PORTAL_TOKEN", ""))
                .andExpect(cookie().maxAge("PORTAL_TOKEN", 0))
                .andExpect(cookie().value("PORTAL_REFRESH", ""))
                .andExpect(cookie().maxAge("PORTAL_REFRESH", 0));
    }

    @Test
    void nearExpiryTokenIsRenewedWithRefreshTokenAndCookiesAreRewritten() throws Exception {
        String oldToken = jwt("jti-old", Instant.now().getEpochSecond() + 60);
        String oldRefresh = jwt("jti-refresh-old", Instant.now().getEpochSecond() + 600);

        upstream.expect(requestTo("http://localhost:8080/api/v1/user/auth/refresh-token"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + oldRefresh))
                .andRespond(withSuccess(
                        "{\"accessToken\":\"token-new\",\"expiresIn\":1800,"
                                + "\"refreshToken\":\"refresh-new\",\"refreshExpiresIn\":604800}",
                        MediaType.APPLICATION_JSON));
        upstream.expect(requestTo("http://localhost:8080/api/v1/user/auth/me"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + oldToken))
                .andRespond(withSuccess("{\"code\":\"OK\",\"data\":{\"username\":\"USER1\"}}",
                        MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/portal/session/me")
                        .cookie(new Cookie("PORTAL_TOKEN", oldToken), new Cookie("PORTAL_REFRESH", oldRefresh)))
                .andExpect(status().isOk())
                .andExpect(cookie().value("PORTAL_TOKEN", "token-new"))
                .andExpect(cookie().maxAge("PORTAL_TOKEN", 1800))
                .andExpect(cookie().httpOnly("PORTAL_TOKEN", true))
                .andExpect(cookie().path("PORTAL_TOKEN", "/"))
                .andExpect(cookie().value("PORTAL_REFRESH", "refresh-new"))
                .andExpect(cookie().maxAge("PORTAL_REFRESH", 604800))
                .andExpect(cookie().path("PORTAL_REFRESH", "/portal"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                        .string(HttpHeaders.SET_COOKIE,
                                allOf(containsString("SameSite=Lax"), containsString("Max-Age=1800"))));
    }

    @Test
    void rejectedRenewalClearsCookiesAndReturnsUnauthorized() throws Exception {
        String oldToken = jwt("jti-rejected", Instant.now().getEpochSecond() + 60);
        String oldRefresh = jwt("jti-refresh-rejected", Instant.now().getEpochSecond() + 600);

        upstream.expect(requestTo("http://localhost:8080/api/v1/user/auth/refresh-token"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + oldRefresh))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"code\":\"UNAUTHORIZED\",\"message\":\"Token cannot be refreshed\"}"));

        mockMvc.perform(get("/portal/session/me")
                        .cookie(new Cookie("PORTAL_TOKEN", oldToken), new Cookie("PORTAL_REFRESH", oldRefresh)))
                .andExpect(status().isUnauthorized())
                .andExpect(cookie().value("PORTAL_TOKEN", ""))
                .andExpect(cookie().maxAge("PORTAL_TOKEN", 0))
                .andExpect(cookie().value("PORTAL_REFRESH", ""))
                .andExpect(cookie().maxAge("PORTAL_REFRESH", 0))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void nearExpiryWithoutRefreshTokenClearsSession() throws Exception {
        String oldToken = jwt("jti-no-refresh", Instant.now().getEpochSecond() + 60);

        mockMvc.perform(get("/portal/session/me").cookie(new Cookie("PORTAL_TOKEN", oldToken)))
                .andExpect(status().isUnauthorized())
                .andExpect(cookie().value("PORTAL_TOKEN", ""))
                .andExpect(cookie().value("PORTAL_REFRESH", ""));
    }

    @Test
    void tokenWithEnoughLifetimeIsNotRenewed() throws Exception {
        String token = jwt("jti-fresh", Instant.now().getEpochSecond() + 1800);

        upstream.expect(requestTo("http://localhost:8080/api/v1/user/auth/me"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andRespond(withSuccess("{\"code\":\"OK\"}", MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/portal/session/me").cookie(new Cookie("PORTAL_TOKEN", token)))
                .andExpect(status().isOk())
                .andExpect(cookie().doesNotExist("PORTAL_TOKEN"));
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

    @Test
    void importTemplateForwardsBinaryResponse() throws Exception {
        byte[] xlsx = {1, 2, 3};
        upstream.expect(requestTo("http://localhost:8080/api/v1/servers/US400CND/orders/import-template"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer token-abc"))
                .andRespond(withSuccess(xlsx, MediaType.parseMediaType(
                                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                        .headers(downloadHeaders("attachment; filename=orders-import-template.xlsx")));

        mockMvc.perform(get("/portal/servers/US400CND/orders/import-template")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(content().bytes(xlsx))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                        .string("Content-Disposition", "attachment; filename=orders-import-template.xlsx"));
    }

    @Test
    void orderHistoryIsProxied() throws Exception {
        upstream.expect(requestTo("http://localhost:8080/api/v1/servers/US400CND/orders/1001/history"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer token-abc"))
                .andRespond(withSuccess("{\"code\":\"OK\",\"data\":[{\"fieldName\":\"STATUS\"}]}",
                        MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/portal/servers/US400CND/orders/1001/history")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].fieldName").value("STATUS"));
    }

    @Test
    void attachmentsAreListedThroughTheProxy() throws Exception {
        upstream.expect(requestTo("http://localhost:8080/api/v1/servers/US400CND/orders/1004/attachments"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("{\"code\":\"OK\",\"data\":[{\"filename\":\"a.txt\"}]}",
                        MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/portal/servers/US400CND/orders/1004/attachments")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].filename").value("a.txt"));
    }

    @Test
    void attachmentUploadForwardsMultipart() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "a.txt", "text/plain",
                "hi".getBytes(StandardCharsets.UTF_8));
        upstream.expect(requestTo("http://localhost:8080/api/v1/servers/US400CND/orders/1004/attachments"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer token-abc"))
                .andExpect(MockRestRequestMatchers.content()
                        .contentTypeCompatibleWith(MediaType.MULTIPART_FORM_DATA))
                .andRespond(withSuccess("{\"code\":\"OK\",\"data\":{\"filename\":\"a.txt\"}}",
                        MediaType.APPLICATION_JSON));

        mockMvc.perform(multipart("/portal/servers/US400CND/orders/1004/attachments")
                        .file(file)
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.filename").value("a.txt"));
    }

    @Test
    void attachmentDownloadForwardsBinaryAndHeaders() throws Exception {
        byte[] content = "abc".getBytes(StandardCharsets.UTF_8);
        upstream.expect(requestTo(
                        "http://localhost:8080/api/v1/servers/US400CND/orders/1004/attachments/att-1"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(content, MediaType.TEXT_PLAIN)
                        .headers(downloadHeaders("attachment; filename=\"a.txt\"")));

        mockMvc.perform(get("/portal/servers/US400CND/orders/1004/attachments/att-1")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(content().bytes(content))
                .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_PLAIN))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                        .string("Content-Disposition", "attachment; filename=\"a.txt\""));
    }

    @Test
    void attachmentDeleteIsProxied() throws Exception {
        upstream.expect(requestTo(
                        "http://localhost:8080/api/v1/servers/US400CND/orders/1004/attachments/att-1"))
                .andExpect(method(HttpMethod.DELETE))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer token-abc"))
                .andRespond(withSuccess("{\"code\":\"OK\",\"data\":{\"deleted\":1}}",
                        MediaType.APPLICATION_JSON));

        mockMvc.perform(delete("/portal/servers/US400CND/orders/1004/attachments/att-1")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.deleted").value(1));
    }

    @Test
    void invalidOrderIdIsRejectedBeforeCallingUpstream() throws Exception {
        mockMvc.perform(get("/portal/servers/US400CND/orders/abc/history")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void calendarHolidaysRequireSessionCookie() throws Exception {
        mockMvc.perform(get("/portal/calendar/holidays?year=2026"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void calendarHolidaysForwardsYearAndBearerToken() throws Exception {
        upstream.expect(requestTo("http://localhost:8080/api/v1/calendar/holidays?year=2026"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer token-abc"))
                .andRespond(withSuccess(
                        "{\"code\":\"OK\",\"data\":[{\"date\":\"2026-01-01\",\"nameZh\":\"元旦\"}]}",
                        MediaType.APPLICATION_JSON));

        mockMvc.perform(get("/portal/calendar/holidays?year=2026")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].date").value("2026-01-01"))
                .andExpect(jsonPath("$.data[0].nameZh").value("元旦"));
    }

    @Test
    void calendarHolidaysRejectsInvalidYearBeforeCallingUpstream() throws Exception {
        mockMvc.perform(get("/portal/calendar/holidays?year=26")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    private HttpHeaders downloadHeaders(String disposition) {
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition);
        return headers;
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
