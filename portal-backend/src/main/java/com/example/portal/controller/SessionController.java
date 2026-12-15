package com.example.portal.controller;

import com.example.portal.dto.LoginRequest;
import com.example.portal.dto.LoginResponse;
import com.example.portal.dto.SessionInfo;
import com.example.portal.exception.UpstreamException;
import com.example.portal.service.IbmiApiClient;
import com.example.portal.service.SessionCookieService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import javax.validation.Valid;

@RestController
@RequestMapping("/portal/session")
public class SessionController {

    private static final long DEFAULT_TTL_SECONDS = 1800;
    private static final long DEFAULT_REFRESH_TTL_SECONDS = 604800;

    private final IbmiApiClient ibmiApiClient;
    private final SessionCookieService sessionCookieService;
    private final ObjectMapper objectMapper;

    public SessionController(IbmiApiClient ibmiApiClient,
                             SessionCookieService sessionCookieService,
                             ObjectMapper objectMapper) {
        this.ibmiApiClient = ibmiApiClient;
        this.sessionCookieService = sessionCookieService;
        this.objectMapper = objectMapper;
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@Valid @RequestBody LoginRequest request, HttpServletResponse response) {
        ResponseEntity<String> upstream = ibmiApiClient.login(request);
        if (!upstream.getStatusCode().is2xxSuccessful()) {
            return UpstreamResponses.passthrough(upstream);
        }

        LoginResponse login = parse(upstream.getBody());
        String token = login.getAccessToken();
        if (!StringUtils.hasText(token)) {
            throw new UpstreamException(HttpStatus.BAD_GATEWAY, "UPSTREAM_ERROR", "登录响应无效");
        }

        long expiresIn = login.getExpiresIn() > 0 ? login.getExpiresIn() : DEFAULT_TTL_SECONDS;
        sessionCookieService.writeToken(response, token, expiresIn);
        if (StringUtils.hasText(login.getRefreshToken())) {
            long refreshExpiresIn = login.getRefreshExpiresIn() > 0
                    ? login.getRefreshExpiresIn() : DEFAULT_REFRESH_TTL_SECONDS;
            sessionCookieService.writeRefreshToken(response, login.getRefreshToken(), refreshExpiresIn);
        }

        return ResponseEntity.ok(new SessionInfo(
                StringUtils.hasText(login.getUsername()) ? login.getUsername() : request.getUsername(),
                StringUtils.hasText(login.getServerId()) ? login.getServerId() : request.getServerId(),
                login.getScope() == null ? "" : login.getScope(),
                expiresIn));
    }

    @GetMapping("/me")
    public ResponseEntity<String> me(HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.me(token));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response) {
        sessionCookieService.revoke(request);
        sessionCookieService.clear(response);
        return ResponseEntity.noContent().build();
    }

    private LoginResponse parse(String body) {
        if (!StringUtils.hasText(body)) {
            throw invalidLoginResponse();
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            JsonNode node = root;
            if (!hasToken(root) && root.path("data").isObject()) {
                node = root.get("data");
            }
            return objectMapper.treeToValue(node, LoginResponse.class);
        } catch (JsonProcessingException ex) {
            throw invalidLoginResponse();
        }
    }

    private boolean hasToken(JsonNode node) {
        return node.hasNonNull("access_token") || node.hasNonNull("accessToken");
    }

    private UpstreamException invalidLoginResponse() {
        return new UpstreamException(HttpStatus.BAD_GATEWAY, "UPSTREAM_ERROR", "登录响应无效");
    }
}
