package com.example.portal.config;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;

/**
 * Adds defensive response headers to every response. Session-bearing portal
 * responses are also marked as non-cacheable so a shared cache can never store
 * a response tied to a user's cookie.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class SecurityHeadersFilter extends OncePerRequestFilter {

    static final String X_FRAME_OPTIONS = "X-Frame-Options";
    static final String X_CONTENT_TYPE_OPTIONS = "X-Content-Type-Options";
    static final String REFERRER_POLICY = "Referrer-Policy";
    static final String CONTENT_SECURITY_POLICY = "Content-Security-Policy";
    static final String CSP_VALUE = "default-src 'self'; frame-ancestors 'none'";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        response.setHeader(X_FRAME_OPTIONS, "DENY");
        response.setHeader(X_CONTENT_TYPE_OPTIONS, "nosniff");
        response.setHeader(REFERRER_POLICY, "same-origin");
        response.setHeader(CONTENT_SECURITY_POLICY, CSP_VALUE);
        if (isPortal(request)) {
            response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        }
        filterChain.doFilter(request, response);
    }

    private boolean isPortal(HttpServletRequest request) {
        String uri = request.getRequestURI();
        return "/portal".equals(uri) || uri.startsWith("/portal/");
    }
}
