package com.example.portal.controller;

import com.example.portal.exception.UpstreamException;
import com.example.portal.service.IbmiApiClient;
import com.example.portal.service.SessionCookieService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import java.util.Map;

/**
 * Calendar proxy. The holiday calendar is global (not tied to a server), so
 * this lives outside {@code /portal/servers/{serverId}} and does not conflict
 * with {@link DataController}.
 */
@RestController
@RequestMapping("/portal/calendar")
public class CalendarController {

    private final IbmiApiClient ibmiApiClient;
    private final SessionCookieService sessionCookieService;

    public CalendarController(IbmiApiClient ibmiApiClient, SessionCookieService sessionCookieService) {
        this.ibmiApiClient = ibmiApiClient;
        this.sessionCookieService = sessionCookieService;
    }

    @GetMapping("/holidays")
    public ResponseEntity<String> holidays(@RequestParam(required = false) String year,
                                           HttpServletRequest request) {
        if (year == null || !year.matches("\\d{4}")) {
            throw new UpstreamException(HttpStatus.BAD_REQUEST,
                    "INVALID_REQUEST", "year 必须是 4 位数字");
        }
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(
                ibmiApiClient.getPath("/api/v1/calendar/holidays", Map.of("year", year), token));
    }
}
