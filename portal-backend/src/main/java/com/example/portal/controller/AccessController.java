package com.example.portal.controller;

import com.example.portal.service.IbmiApiClient;
import com.example.portal.service.SessionCookieService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;

/**
 * Menu access requests: catalog, submit and my requests, forwarded with the
 * session user's token.
 */
@RestController
@RequestMapping("/portal/access")
public class AccessController {

    private final IbmiApiClient ibmiApiClient;
    private final SessionCookieService sessionCookieService;

    public AccessController(IbmiApiClient ibmiApiClient, SessionCookieService sessionCookieService) {
        this.ibmiApiClient = ibmiApiClient;
        this.sessionCookieService = sessionCookieService;
    }

    @GetMapping("/catalog")
    public ResponseEntity<String> catalog(HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.getPath("/api/v1/user/access/catalog", token));
    }

    @PostMapping("/requests")
    public ResponseEntity<String> submit(@RequestBody String body, HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(
                ibmiApiClient.postPath("/api/v1/user/access/requests", body, token));
    }

    @GetMapping("/requests")
    public ResponseEntity<String> mine(HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.getPath("/api/v1/user/access/requests", token));
    }

    @GetMapping("/granted")
    public ResponseEntity<String> granted(HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.getPath("/api/v1/user/access/granted", token));
    }

    @PostMapping("/requests/{id}/cancel")
    public ResponseEntity<String> cancel(@PathVariable String id, HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(
                ibmiApiClient.postPath("/api/v1/user/access/requests/" + id + "/cancel", null, token));
    }
}
