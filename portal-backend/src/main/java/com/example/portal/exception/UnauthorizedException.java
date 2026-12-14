package com.example.portal.exception;

/**
 * Thrown when no portal session cookie is present.
 */
public class UnauthorizedException extends RuntimeException {

    public UnauthorizedException() {
        super("未登录");
    }
}
