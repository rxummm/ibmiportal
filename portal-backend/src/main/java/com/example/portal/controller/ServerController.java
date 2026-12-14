package com.example.portal.controller;

import com.example.portal.service.IbmiApiClient;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public server list for the login page. No session cookie is required.
 */
@RestController
@RequestMapping("/portal")
public class ServerController {

    private final IbmiApiClient ibmiApiClient;

    public ServerController(IbmiApiClient ibmiApiClient) {
        this.ibmiApiClient = ibmiApiClient;
    }

    @GetMapping("/servers")
    public ResponseEntity<String> servers() {
        return UpstreamResponses.passthrough(ibmiApiClient.servers());
    }
}
