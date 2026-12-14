package com.example.portal.controller;

import com.example.portal.service.IbmiApiClient;
import com.example.portal.service.SessionCookieService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Notification center proxy. The session user's token is forwarded; the API
 * only ever returns the current user's notifications.
 */
@RestController
@RequestMapping("/portal/notifications")
public class NotificationController {

    private final IbmiApiClient ibmiApiClient;
    private final SessionCookieService sessionCookieService;

    public NotificationController(IbmiApiClient ibmiApiClient, SessionCookieService sessionCookieService) {
        this.ibmiApiClient = ibmiApiClient;
        this.sessionCookieService = sessionCookieService;
    }

    @GetMapping
    public ResponseEntity<String> notifications(@RequestParam(required = false) Integer page,
                                                @RequestParam(required = false) Integer size,
                                                HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        Map<String, String> params = new LinkedHashMap<>();
        if (page != null) {
            params.put("page", String.valueOf(page));
        }
        if (size != null) {
            params.put("size", String.valueOf(size));
        }
        return UpstreamResponses.passthrough(
                ibmiApiClient.getPath("/api/v1/user/notifications", params, token));
    }

    @GetMapping("/unread-count")
    public ResponseEntity<String> unreadCount(HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(
                ibmiApiClient.getPath("/api/v1/user/notifications/unread-count", token));
    }

    @PostMapping("/{id}/read")
    public ResponseEntity<String> markRead(@PathVariable String id, HttpServletRequest request) {
        if (!id.matches("[A-Za-z0-9-]{1,36}")) {
            throw new IllegalArgumentException("Invalid notification id");
        }
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(
                ibmiApiClient.postPath("/api/v1/user/notifications/" + id + "/read", null, token));
    }

    @PostMapping("/read-all")
    public ResponseEntity<String> markAllRead(HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(
                ibmiApiClient.postPath("/api/v1/user/notifications/read-all", null, token));
    }
}
