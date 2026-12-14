package com.example.portal.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory JWT revocation list keyed by the token's {@code jti} claim.
 *
 * <p>The BFF does not verify the JWT signature (the IBM i API does that); it
 * only reads the payload to obtain {@code jti} and {@code exp}. Entries are
 * dropped once {@code exp} has passed, so the map cannot grow without bound.
 *
 * <p>This is a single-instance store: it is lost on restart and not shared
 * between instances. A cluster needs a shared store (for example Redis).
 */
@Service
public class TokenRevocationService {

    private static final long DEFAULT_RETENTION_SECONDS = 1800;

    private final ObjectMapper objectMapper;
    private final Map<String, Long> revoked = new ConcurrentHashMap<>();

    public TokenRevocationService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    /** Revokes the token until its expiry. Invalid tokens without a jti are ignored. */
    public void revoke(String token) {
        Claims claims = parse(token);
        if (claims == null || claims.jti == null) {
            return;
        }
        long now = now();
        long expiresAt = claims.exp > 0 ? claims.exp : now + DEFAULT_RETENTION_SECONDS;
        revoked.put(claims.jti, Math.max(expiresAt, now + 1));
        purgeExpired();
    }

    public boolean isRevoked(String token) {
        purgeExpired();
        Claims claims = parse(token);
        if (claims == null || claims.jti == null) {
            return false;
        }
        Long expiresAt = revoked.get(claims.jti);
        return expiresAt != null && expiresAt > now();
    }

    /** Epoch seconds of the token's {@code exp} claim, or null when it cannot be read. */
    public Long expiresAt(String token) {
        Claims claims = parse(token);
        return claims == null || claims.exp <= 0 ? null : claims.exp;
    }

    private void purgeExpired() {
        long now = now();
        revoked.entrySet().removeIf(entry -> entry.getValue() <= now);
    }

    private long now() {
        return Instant.now().getEpochSecond();
    }

    private Claims parse(String token) {
        if (!StringUtils.hasText(token)) {
            return null;
        }
        String[] parts = token.split("\\.");
        if (parts.length < 2) {
            return null;
        }
        try {
            byte[] payload = Base64.getUrlDecoder().decode(pad(parts[1]));
            JsonNode node = objectMapper.readTree(payload);
            String jti = node.hasNonNull("jti") ? node.get("jti").asText() : null;
            long exp = node.hasNonNull("exp") ? node.get("exp").asLong() : 0L;
            return new Claims(jti, exp);
        } catch (IllegalArgumentException | IOException ex) {
            return null;
        }
    }

    private String pad(String value) {
        int remainder = value.length() % 4;
        if (remainder == 0) {
            return value;
        }
        StringBuilder padded = new StringBuilder(value);
        for (int i = 0; i < 4 - remainder; i++) {
            padded.append('=');
        }
        return padded.toString();
    }

    private static final class Claims {
        private final String jti;
        private final long exp;

        private Claims(String jti, long exp) {
            this.jti = jti;
            this.exp = exp;
        }
    }
}
