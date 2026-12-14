package com.example.portal.controller;

import com.example.portal.service.IbmiApiClient;
import com.example.portal.service.SessionCookieService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/portal")
public class PasswordController {

    private final IbmiApiClient ibmiApiClient;
    private final SessionCookieService sessionCookieService;

    public PasswordController(IbmiApiClient ibmiApiClient, SessionCookieService sessionCookieService) {
        this.ibmiApiClient = ibmiApiClient;
        this.sessionCookieService = sessionCookieService;
    }

    /**
     * The JSON body is forwarded untouched so the BFF never handles the
     * plaintext passwords beyond passing them through.
     */
    @PostMapping(value = "/password", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> changePassword(@RequestBody String body, HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.changePassword(token, body));
    }
}
