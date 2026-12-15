package com.example.portal.service;

import com.example.portal.config.IbmiApiProperties;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;

import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Streams the notification SSE endpoint of the IBM i API to the browser.
 *
 * <p>RestTemplate buffers the whole response, so this proxy uses a plain
 * {@link HttpURLConnection} and forwards every chunk as soon as it arrives.
 * When the browser disconnects the write fails and the upstream connection is
 * closed in the finally block.
 */
@Service
public class NotificationStreamProxy {

    private static final String PATH = "/api/v1/user/notifications/stream";
    private static final int CONNECT_TIMEOUT_MS = 5000;
    private static final int BUFFER_SIZE = 1024;

    private final IbmiApiProperties properties;

    public NotificationStreamProxy(IbmiApiProperties properties) {
        this.properties = properties;
    }

    /**
     * Opens the upstream stream and copies it to the servlet response. The
     * response is only committed once the upstream answered successfully.
     */
    public void forward(String token, HttpServletResponse response) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(baseUrl() + PATH).openConnection();
        try {
            connection.setRequestMethod("GET");
            connection.setRequestProperty(HttpHeaders.AUTHORIZATION, "Bearer " + token);
            connection.setRequestProperty(HttpHeaders.ACCEPT, MediaType.TEXT_EVENT_STREAM_VALUE);
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            // SSE is long-lived; the API sends a heartbeat every 30 seconds.
            connection.setReadTimeout(0);
            connection.setUseCaches(false);

            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                response.setStatus(status);
                response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                copy(connection.getErrorStream(), response.getOutputStream());
                return;
            }

            response.setStatus(HttpURLConnection.HTTP_OK);
            response.setContentType(MediaType.TEXT_EVENT_STREAM_VALUE);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setHeader(HttpHeaders.CACHE_CONTROL, "no-cache");
            response.setHeader("X-Accel-Buffering", "no");
            response.setHeader(HttpHeaders.CONNECTION, "keep-alive");

            OutputStream out = response.getOutputStream();
            try (InputStream in = connection.getInputStream()) {
                byte[] buffer = new byte[BUFFER_SIZE];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    out.flush();
                }
            }
        } finally {
            connection.disconnect();
        }
    }

    private void copy(InputStream in, OutputStream out) throws IOException {
        if (in == null) {
            return;
        }
        try (InputStream stream = in) {
            byte[] buffer = new byte[BUFFER_SIZE];
            int read;
            while ((read = stream.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            out.flush();
        }
    }

    private String baseUrl() {
        String base = properties.getBaseUrl();
        if (base == null || base.isBlank()) {
            return "http://localhost:8080";
        }
        return base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
    }
}
