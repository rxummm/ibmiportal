package com.example.portal.dto;

import javax.validation.constraints.NotBlank;

/**
 * Login payload. Intentionally has no toString() so the password can never be
 * printed by accident.
 */
public class LoginRequest {

    @NotBlank(message = "serverId 不能为空")
    private String serverId;

    @NotBlank(message = "username 不能为空")
    private String username;

    @NotBlank(message = "password 不能为空")
    private String password;

    public String getServerId() {
        return serverId;
    }

    public void setServerId(String serverId) {
        this.serverId = serverId;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }
}
