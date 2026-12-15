package com.example.portal.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/**
 * Upstream login response. The API may use OAuth-style snake_case names
 * (access_token / expires_in) or the camelCase used elsewhere, so both are
 * accepted. Unknown fields (menus, token_type, ...) are ignored.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public class LoginResponse {

    @JsonAlias("access_token")
    private String accessToken;

    @JsonAlias("expires_in")
    private long expiresIn;

    @JsonAlias("refresh_token")
    private String refreshToken;

    @JsonAlias("refresh_expires_in")
    private long refreshExpiresIn;

    private String username;

    @JsonAlias("server_id")
    private String serverId;

    private String scope;

    public String getAccessToken() {
        return accessToken;
    }

    public void setAccessToken(String accessToken) {
        this.accessToken = accessToken;
    }

    public long getExpiresIn() {
        return expiresIn;
    }

    public void setExpiresIn(long expiresIn) {
        this.expiresIn = expiresIn;
    }

    public String getRefreshToken() {
        return refreshToken;
    }

    public void setRefreshToken(String refreshToken) {
        this.refreshToken = refreshToken;
    }

    public long getRefreshExpiresIn() {
        return refreshExpiresIn;
    }

    public void setRefreshExpiresIn(long refreshExpiresIn) {
        this.refreshExpiresIn = refreshExpiresIn;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getServerId() {
        return serverId;
    }

    public void setServerId(String serverId) {
        this.serverId = serverId;
    }

    public String getScope() {
        return scope;
    }

    public void setScope(String scope) {
        this.scope = scope;
    }
}
