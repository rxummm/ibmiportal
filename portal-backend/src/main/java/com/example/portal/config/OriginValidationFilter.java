package com.example.portal.config;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.util.Locale;

/**
 * CSRF defence for the cookie-based session: every state-changing request under
 * /portal (including login and logout) must come from an origin listed in
 * portal.allowed-origins. Origin is used when present, otherwise the
 * scheme+host+port of Referer.
 *
 * <p>When neither header is present the request is let through: browsers always
 * send at least one of them for state-changing requests, so this only affects
 * non-browser clients (curl, health checks), which are not CSRF targets.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class OriginValidationFilter extends OncePerRequestFilter {

    private static final String FORBIDDEN_BODY = "{\"code\":\"FORBIDDEN\",\"message\":\"Invalid origin\"}";

    private final PortalProperties properties;

    public OriginValidationFilter(PortalProperties properties) {
        this.properties = properties;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        if (requiresOriginCheck(request)) {
            String origin = request.getHeader(HttpHeaders.ORIGIN);
            String referer = request.getHeader(HttpHeaders.REFERER);
            if (StringUtils.hasText(origin)) {
                if (!isAllowed(origin)) {
                    reject(response);
                    return;
                }
            } else if (StringUtils.hasText(referer)) {
                if (!isAllowed(referer)) {
                    reject(response);
                    return;
                }
            }
        }
        filterChain.doFilter(request, response);
    }

    private boolean requiresOriginCheck(HttpServletRequest request) {
        String method = request.getMethod();
        if (HttpMethod.GET.matches(method) || HttpMethod.HEAD.matches(method)) {
            return false;
        }
        String uri = request.getRequestURI();
        return "/portal".equals(uri) || uri.startsWith("/portal/");
    }

    private boolean isAllowed(String value) {
        String origin = normalize(value);
        if (origin == null) {
            return false;
        }
        for (String allowed : properties.getAllowedOrigins()) {
            if (origin.equals(normalize(allowed))) {
                return true;
            }
        }
        return false;
    }

    /**
     * Reduces an Origin header or a full Referer URL to scheme://host[:port],
     * lower-cased, with default ports removed.
     */
    private String normalize(String value) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        try {
            URI uri = URI.create(value.trim());
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) {
                return null;
            }
            scheme = scheme.toLowerCase(Locale.ROOT);
            host = host.toLowerCase(Locale.ROOT);
            int port = uri.getPort();
            if (("http".equals(scheme) && port == 80) || ("https".equals(scheme) && port == 443)) {
                port = -1;
            }
            return port == -1 ? scheme + "://" + host : scheme + "://" + host + ":" + port;
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private void reject(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(FORBIDDEN_BODY);
    }
}
