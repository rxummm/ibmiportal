package com.example.portal.controller;

import com.example.portal.service.IbmiApiClient;
import com.example.portal.service.SessionCookieService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/portal")
public class MenuController {

    private final IbmiApiClient ibmiApiClient;
    private final SessionCookieService sessionCookieService;

    public MenuController(IbmiApiClient ibmiApiClient, SessionCookieService sessionCookieService) {
        this.ibmiApiClient = ibmiApiClient;
        this.sessionCookieService = sessionCookieService;
    }

    @GetMapping("/menus")
    public ResponseEntity<String> menus(HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.menus(token));
    }
}
