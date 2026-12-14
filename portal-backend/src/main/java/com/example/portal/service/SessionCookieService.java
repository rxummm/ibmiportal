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
 * Reads and writes the httpOnly session cookie that carries the user JWT.
 * The token itself is never logged or returned in a response body.
 */
@Service
public class SessionCookieService {

    private final PortalProperties properties;
    private final TokenRevocationService tokenRevocationService;

    public SessionCookieService(PortalProperties properties, TokenRevocationService tokenRevocationService) {
        this.properties = properties;
        this.tokenRevocationService = tokenRevocationService;
    }

    public void writeToken(HttpServletResponse response, String token, long maxAgeSeconds) {
        long maxAge = maxAgeSeconds > 0 ? maxAgeSeconds : 1800;
        response.addHeader(HttpHeaders.SET_COOKIE, build(token, Duration.ofSeconds(maxAge)).toString());
    }

    public void clear(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, build("", Duration.ZERO).toString());
    }

    public String readToken(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        String name = properties.getCookie().getName();
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                String value = cookie.getValue();
                return StringUtils.hasText(value) ? value : null;
            }
        }
        return null;
    }

    public String requireToken(HttpServletRequest request) {
        String token = readToken(request);
        if (token == null || tokenRevocationService.isRevoked(token)) {
            throw new UnauthorizedException();
        }
        return token;
    }

    /**
     * Adds the current cookie's JWT to the revocation list, so a copied cookie
     * stops working before its natural expiry.
     */
    public void revoke(HttpServletRequest request) {
        String token = readToken(request);
        if (token != null) {
            tokenRevocationService.revoke(token);
        }
    }

    private ResponseCookie build(String value, Duration maxAge) {
        PortalProperties.Cookie cookie = properties.getCookie();
        return ResponseCookie.from(cookie.getName(), value)
                .httpOnly(true)
                .secure(cookie.isSecure())
                .sameSite("Lax")
                .path("/")
                .maxAge(maxAge)
                .build();
    }
}
