package com.example.portal.config;

import com.example.portal.dto.ErrorResponse;
import com.example.portal.dto.LoginResponse;
import com.example.portal.exception.UpstreamException;
import com.example.portal.service.IbmiApiClient;
import com.example.portal.service.SessionCookieService;
import com.example.portal.service.TokenRevocationService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;

/**
 * Sliding session renewal: when the JWT in the session cookie is close to
 * expiry, it is exchanged for a fresh one at the IBM i API and the cookie is
 * rewritten. Idle sessions still expire: once the upstream refuses the
 * renewal (401) the cookie is cleared and the browser is told to log in again.
 *
 * <p>The JWT payload is only decoded (never verified) here; the API remains
 * the authority on whether the token is valid.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 30)
public class SessionRenewalFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(SessionRenewalFilter.class);
    private static final long DEFAULT_REFRESH_TTL_SECONDS = 604800;

    /** Reported to the browser after a successful renewal so it can reset its countdown. */
    public static final String HEADER_EXPIRES_IN = "X-Session-Expires-In";

    private final PortalProperties properties;
    private final SessionCookieService sessionCookieService;
    private final IbmiApiClient ibmiApiClient;
    private final TokenRevocationService tokenRevocationService;
    private final ObjectMapper objectMapper;

    public SessionRenewalFilter(PortalProperties properties,
                                SessionCookieService sessionCookieService,
                                IbmiApiClient ibmiApiClient,
                                TokenRevocationService tokenRevocationService,
                                ObjectMapper objectMapper) {
        this.properties = properties;
        this.sessionCookieService = sessionCookieService;
        this.ibmiApiClient = ibmiApiClient;
        this.tokenRevocationService = tokenRevocationService;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (HttpMethod.OPTIONS.matches(request.getMethod())) {
            return true;
        }
        String uri = request.getRequestURI();
        if (!"/portal".equals(uri) && !uri.startsWith("/portal/")) {
            return true;
        }
        // Login has no session yet; logout must not resurrect a session;
        // the server list is public.
        return "/portal/session/login".equals(uri)
                || "/portal/session/logout".equals(uri)
                || "/portal/servers".equals(uri);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        String token = sessionCookieService.readToken(request);
        if (!StringUtils.hasText(token) || tokenRevocationService.isRevoked(token)) {
            filterChain.doFilter(request, response);
            return;
        }

        Long expiresAt = tokenRevocationService.expiresAt(token);
        if (expiresAt == null) {
            filterChain.doFilter(request, response);
            return;
        }
        long remainingSeconds = expiresAt - Instant.now().getEpochSecond();
        if (remainingSeconds >= properties.getSession().getRenewThreshold().toSeconds()) {
            filterChain.doFilter(request, response);
            return;
        }

        String refreshToken = sessionCookieService.readRefreshToken(request);
        if (!StringUtils.hasText(refreshToken) || tokenRevocationService.isRevoked(refreshToken)) {
            // No usable refresh token: the session cannot be extended.
            sessionCookieService.clear(response);
            writeUnauthorized(response);
            return;
        }

        ResponseEntity<String> upstream;
        try {
            upstream = ibmiApiClient.refreshToken(refreshToken);
        } catch (UpstreamException ex) {
            // The API is unreachable: keep the current session and let the
            // request continue; the token may still be valid for a while.
            log.warn("Session renewal unavailable: {}", ex.getMessage());
            filterChain.doFilter(request, response);
            return;
        }

        if (upstream.getStatusCode() == HttpStatus.UNAUTHORIZED) {
            sessionCookieService.clear(response);
            writeUnauthorized(response);
            return;
        }

        if (upstream.getStatusCode().is2xxSuccessful()) {
            LoginResponse renewed = parse(upstream.getBody());
            if (renewed != null && StringUtils.hasText(renewed.getAccessToken())) {
                long expiresIn = sessionCookieService.writeToken(
                        response, renewed.getAccessToken(), renewed.getExpiresIn());
                response.setHeader(HEADER_EXPIRES_IN, Long.toString(expiresIn));
                if (StringUtils.hasText(renewed.getRefreshToken())) {
                    long refreshTtl = renewed.getRefreshExpiresIn() > 0
                            ? renewed.getRefreshExpiresIn() : DEFAULT_REFRESH_TTL_SECONDS;
                    sessionCookieService.writeRefreshToken(response, renewed.getRefreshToken(), refreshTtl);
                }
            }
        }

        filterChain.doFilter(request, response);
    }

    private LoginResponse parse(String body) {
        if (!StringUtils.hasText(body)) {
            return null;
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            JsonNode node = root;
            if (!hasToken(root) && root.path("data").isObject()) {
                node = root.get("data");
            }
            return objectMapper.treeToValue(node, LoginResponse.class);
        } catch (JsonProcessingException ex) {
            return null;
        }
    }

    private boolean hasToken(JsonNode node) {
        return node.hasNonNull("access_token") || node.hasNonNull("accessToken");
    }

    private void writeUnauthorized(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(
                objectMapper.writeValueAsString(ErrorResponse.of("UNAUTHORIZED", "未登录")));
    }
}
