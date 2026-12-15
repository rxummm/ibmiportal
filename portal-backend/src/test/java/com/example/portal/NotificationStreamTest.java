package com.example.portal;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import javax.servlet.http.Cookie;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The SSE proxy: cookie enforcement and streaming of upstream chunks.
 */
@SpringBootTest
@AutoConfigureMockMvc
class NotificationStreamTest {

    private static final String PATH = "/api/v1/user/notifications/stream";
    private static final AtomicReference<String> AUTHORIZATION = new AtomicReference<>();
    private static HttpServer upstream;
    private static int upstreamPort;

    @Autowired
    private MockMvc mockMvc;

    @DynamicPropertySource
    static void upstreamProperties(DynamicPropertyRegistry registry) {
        startUpstream();
        registry.add("ibmi.api.base-url", () -> "http://127.0.0.1:" + upstreamPort);
    }

    @AfterAll
    static void stopUpstream() {
        if (upstream != null) {
            upstream.stop(0);
        }
    }

    @Test
    void missingCookieReturnsUnauthorized() throws Exception {
        mockMvc.perform(get("/portal/notifications/stream"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void upstreamStreamIsForwardedChunkByChunk() throws Exception {
        MvcResult result = mockMvc.perform(get("/portal/notifications/stream")
                        .cookie(new Cookie("PORTAL_TOKEN", "token-abc")))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", containsString("text/event-stream")))
                .andExpect(header().string("Cache-Control", "no-cache"))
                .andExpect(header().string("X-Accel-Buffering", "no"))
                .andReturn();

        assertThat(AUTHORIZATION.get()).isEqualTo("Bearer token-abc");
        String body = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(body).contains("event: unread");
        assertThat(body).contains("\"count\":2");
        assertThat(body).contains("event: notification");
        assertThat(body).contains("\"id\":\"n1\"");
    }

    private static synchronized void startUpstream() {
        if (upstream != null) {
            return;
        }
        try {
            upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            upstream.createContext(PATH, exchange -> {
                AUTHORIZATION.set(exchange.getRequestHeaders().getFirst("Authorization"));
                exchange.getResponseHeaders().add("Content-Type", "text/event-stream");
                exchange.sendResponseHeaders(200, 0);
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write("event: unread\ndata: {\"count\":2}\n\n"
                            .getBytes(StandardCharsets.UTF_8));
                    out.flush();
                    out.write("event: notification\ndata: {\"id\":\"n1\"}\n\n"
                            .getBytes(StandardCharsets.UTF_8));
                    out.flush();
                }
            });
            upstream.start();
            upstreamPort = upstream.getAddress().getPort();
        } catch (IOException e) {
            throw new IllegalStateException("Unable to start the mock upstream", e);
        }
    }
}
