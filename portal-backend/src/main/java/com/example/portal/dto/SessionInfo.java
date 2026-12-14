package com.example.portal.dto;

/**
 * Session summary returned to the browser after login. Never contains the JWT.
 */
public class SessionInfo {

    private final String username;
    private final String serverId;
    private final String scope;
    private final long expiresIn;

    public SessionInfo(String username, String serverId, String scope, long expiresIn) {
        this.username = username;
        this.serverId = serverId;
        this.scope = scope;
        this.expiresIn = expiresIn;
    }

    public String getUsername() {
        return username;
    }

    public String getServerId() {
        return serverId;
    }

    public String getScope() {
        return scope;
    }

    public long getExpiresIn() {
        return expiresIn;
    }
}
