package com.example.portal.exception;

import org.springframework.http.HttpStatus;

/**
 * Raised when the upstream IBM i API cannot be reached or returns a payload
 * the BFF cannot use.
 */
public class UpstreamException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public UpstreamException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }
}
