package com.example.portal.service;

import com.example.portal.config.PortalProperties;
import com.example.portal.exception.UnauthorizedException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import javax.servlet.http.Cookie;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.time.Duration;

/**
 * Reads and writes the httpOnly session cookies: the short-lived access token
 * (sent to the API) and the long-lived refresh token (scoped to the portal, so
 * it is never proxied). Tokens are never logged or returned in a body.
 */
@Service
public class SessionCookieService {

    private static final long DEFAULT_ACCESS_MAX_AGE = 1800;
    private static final long DEFAULT_REFRESH_MAX_AGE = 604800;

    private final PortalProperties properties;
    private final TokenRevocationService tokenRevocationService;

    public SessionCookieService(PortalProperties properties, TokenRevocationService tokenRevocationService) {
        this.properties = properties;
        this.tokenRevocationService = tokenRevocationService;
    }

    /**
     * Writes the access-token cookie and returns the effective max-age, so
     * callers can report the real expiry (for example in a response header).
     */
    public long writeToken(HttpServletResponse response, String token, long maxAgeSeconds) {
        long maxAge = maxAgeSeconds > 0 ? maxAgeSeconds : DEFAULT_ACCESS_MAX_AGE;
        write(response, properties.getCookie().getName(), token, maxAge, properties.getCookie().getPath());
        return maxAge;
    }

    public void writeRefreshToken(HttpServletResponse response, String token, long maxAgeSeconds) {
        long maxAge = maxAgeSeconds > 0 ? maxAgeSeconds : DEFAULT_REFRESH_MAX_AGE;
        write(response, properties.getCookie().getRefreshName(), token, maxAge,
                properties.getCookie().getRefreshPath());
    }

    public void clear(HttpServletResponse response) {
        write(response, properties.getCookie().getName(), "", 0, properties.getCookie().getPath());
        write(response, properties.getCookie().getRefreshName(), "", 0,
                properties.getCookie().getRefreshPath());
    }

    public String readToken(HttpServletRequest request) {
        return read(request, properties.getCookie().getName());
    }

    public String readRefreshToken(HttpServletRequest request) {
        return read(request, properties.getCookie().getRefreshName());
    }

    public String requireToken(HttpServletRequest request) {
        String token = readToken(request);
        if (token == null || tokenRevocationService.isRevoked(token)) {
            throw new UnauthorizedException();
        }
        return token;
    }

    /**
     * Adds both session tokens to the revocation list, so copied cookies stop
     * working before their natural expiry.
     */
    public void revoke(HttpServletRequest request) {
        revokeToken(readToken(request));
        revokeToken(readRefreshToken(request));
    }

    private void revokeToken(String token) {
        if (token != null) {
            tokenRevocationService.revoke(token);
        }
    }

    private String read(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                String value = cookie.getValue();
                return StringUtils.hasText(value) ? value : null;
            }
        }
        return null;
    }

    private void write(HttpServletResponse response, String name, String value, long maxAgeSeconds, String path) {
        response.addHeader(HttpHeaders.SET_COOKIE,
                build(name, value, Duration.ofSeconds(maxAgeSeconds), path).toString());
    }

    private ResponseCookie build(String name, String value, Duration maxAge, String path) {
        PortalProperties.Cookie cookie = properties.getCookie();
        return ResponseCookie.from(name, value)
                .httpOnly(true)
                .secure(cookie.isSecure())
                .sameSite("Lax")
                .path(path)
                .maxAge(maxAge)
                .build();
    }
}
