package com.example.portal.controller;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * Rebuilds an upstream response so the body and status are forwarded as-is and
 * the content type is preserved (a bare String would otherwise become text/plain).
 */
final class UpstreamResponses {

    private UpstreamResponses() {
    }

    static ResponseEntity<String> passthrough(ResponseEntity<String> upstream) {
        HttpHeaders headers = new HttpHeaders();
        MediaType contentType = upstream.getHeaders().getContentType();
        headers.setContentType(contentType != null ? contentType : MediaType.APPLICATION_JSON);
        return new ResponseEntity<>(upstream.getBody(), headers, upstream.getStatusCode());
    }
}
