package com.example.portal.dto;

import com.example.portal.config.TraceFilter;
import org.slf4j.MDC;

public class ErrorResponse {

    private final String code;
    private final String message;
    private final String traceId;

    public ErrorResponse(String code, String message, String traceId) {
        this.code = code;
        this.message = message;
        this.traceId = traceId;
    }

    public static ErrorResponse of(String code, String message) {
        return new ErrorResponse(code, message, MDC.get(TraceFilter.MDC_KEY));
    }

    public String getCode() {
        return code;
    }

    public String getMessage() {
        return message;
    }

    public String getTraceId() {
        return traceId;
    }
}
