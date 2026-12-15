package com.example.portal.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

@ConfigurationProperties(prefix = "portal")
public class PortalProperties {

    private Cookie cookie = new Cookie();
    private Session session = new Session();
    private Cors cors = new Cors();
    private List<String> allowedOrigins = new ArrayList<>(Arrays.asList("http://localhost:5175"));

    public Cookie getCookie() {
        return cookie;
    }

    public void setCookie(Cookie cookie) {
        this.cookie = cookie;
    }

    public Session getSession() {
        return session;
    }

    public void setSession(Session session) {
        this.session = session;
    }

    public Cors getCors() {
        return cors;
    }

    public void setCors(Cors cors) {
        this.cors = cors;
    }

    public List<String> getAllowedOrigins() {
        return allowedOrigins;
    }

    public void setAllowedOrigins(List<String> allowedOrigins) {
        this.allowedOrigins = allowedOrigins;
    }

    public static class Cookie {

        /** Access token cookie used to call the API. */
        private String name = "PORTAL_TOKEN";
        private String path = "/";
        /** Long-lived refresh token cookie, scoped to the portal. */
        private String refreshName = "PORTAL_REFRESH";
        private String refreshPath = "/portal";
        private boolean secure = false;

        public String getName() {
            return name;
        }

        public void setName(String name) {
            this.name = name;
        }

        public String getPath() {
            return path;
        }

        public void setPath(String path) {
            this.path = path;
        }

        public String getRefreshName() {
            return refreshName;
        }

        public void setRefreshName(String refreshName) {
            this.refreshName = refreshName;
        }

        public String getRefreshPath() {
            return refreshPath;
        }

        public void setRefreshPath(String refreshPath) {
            this.refreshPath = refreshPath;
        }

        public boolean isSecure() {
            return secure;
        }

        public void setSecure(boolean secure) {
            this.secure = secure;
        }
    }

    public static class Session {

        /**
         * When the remaining lifetime of the session JWT drops below this
         * value, the BFF renews it against the IBM i API.
         */
        private Duration renewThreshold = Duration.ofMinutes(10);

        public Duration getRenewThreshold() {
            return renewThreshold;
        }

        public void setRenewThreshold(Duration renewThreshold) {
            this.renewThreshold = renewThreshold;
        }
    }

    public static class Cors {

        private List<String> allowedOrigins =
                new ArrayList<>(Arrays.asList("http://localhost:5175"));

        public List<String> getAllowedOrigins() {
            return allowedOrigins;
        }

        public void setAllowedOrigins(List<String> allowedOrigins) {
            this.allowedOrigins = allowedOrigins;
        }
    }
}
