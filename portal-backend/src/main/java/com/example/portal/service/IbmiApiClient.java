package com.example.portal.service;

import com.example.portal.config.IbmiApiProperties;
import com.example.portal.exception.UpstreamException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.net.URI;
import java.util.Collections;
import java.util.Map;

/**
 * Thin proxy to the IBM i REST API. Every method returns the upstream status
 * and body unchanged; the BFF never inspects or logs credentials or tokens.
 */
@Service
public class IbmiApiClient {

    private static final Logger log = LoggerFactory.getLogger(IbmiApiClient.class);
    private static final String API_PREFIX = "/api/v1";

    private final RestTemplate restTemplate;
    private final IbmiApiProperties properties;

    public IbmiApiClient(RestTemplate restTemplate, IbmiApiProperties properties) {
        this.restTemplate = restTemplate;
        this.properties = properties;
    }

    public ResponseEntity<String> login(Object body) {
        return exchange(HttpMethod.POST, base().path(API_PREFIX + "/user/auth/login"), null, body);
    }

    public ResponseEntity<String> servers() {
        return exchange(HttpMethod.GET, base().path(API_PREFIX + "/admin/auth/servers"), null, null);
    }

    public ResponseEntity<String> me(String token) {
        return exchange(HttpMethod.GET, base().path(API_PREFIX + "/user/auth/me"), token, null);
    }

    /**
     * Exchanges a refresh token for a new access + refresh token pair. The
     * refresh token travels in the Authorization header, never in the URL.
     */
    public ResponseEntity<String> refreshToken(String refreshToken) {
        return exchange(HttpMethod.POST, base().path(API_PREFIX + "/user/auth/refresh-token"),
                refreshToken, null);
    }

    public ResponseEntity<String> menus(String token) {
        return exchange(HttpMethod.GET, base().path(API_PREFIX + "/user/menus"), token, null);
    }

    public ResponseEntity<String> libraries(String serverId, String token) {
        return exchange(HttpMethod.GET, server(serverId).pathSegment("ibmi", "libraries"), token, null);
    }

    public ResponseEntity<String> tables(String serverId, String lib, String token) {
        return exchange(HttpMethod.GET, server(serverId).pathSegment("ibmi", lib, "tables"), token, null);
    }

    public ResponseEntity<String> query(String serverId, String lib, String table,
                                        Integer page, Integer size, String token) {
        UriComponentsBuilder uri = server(serverId).pathSegment(lib, table);
        addPaging(uri, page, size);
        return exchange(HttpMethod.GET, uri, token, null);
    }

    public ResponseEntity<String> orders(String serverId, Map<String, String> params, String token) {
        UriComponentsBuilder uri = server(serverId).pathSegment("orders");
        params.forEach((key, value) -> {
            if (value != null && !value.isBlank()) {
                uri.queryParam(key, value);
            }
        });
        return exchange(HttpMethod.GET, uri, token, null);
    }

    public ResponseEntity<String> customers(String serverId, Integer page, Integer size, String token) {
        UriComponentsBuilder uri = server(serverId).pathSegment("customers");
        addPaging(uri, page, size);
        return exchange(HttpMethod.GET, uri, token, null);
    }

    public ResponseEntity<String> changePassword(String token, String body) {
        return exchange(HttpMethod.POST, base().path(API_PREFIX + "/user/auth/password"), token, body);
    }

    public ResponseEntity<String> getPath(String path, String token) {
        return exchange(HttpMethod.GET, base().path(path), token, null);
    }

    public ResponseEntity<String> getPath(String path, Map<String, String> params, String token) {
        UriComponentsBuilder uri = base().path(path);
        params.forEach((key, value) -> {
            if (value != null && !value.isBlank()) {
                uri.queryParam(key, value);
            }
        });
        return exchange(HttpMethod.GET, uri, token, null);
    }

    public ResponseEntity<String> deletePath(String path, String token) {
        return exchange(HttpMethod.DELETE, base().path(path), token, null);
    }

    public ResponseEntity<String> putPath(String path, String body, String token) {
        return exchange(HttpMethod.PUT, base().path(path), token, body);
    }

    public ResponseEntity<byte[]> exportOrders(String serverId, String query, String token) {
        UriComponentsBuilder uri = server(serverId).pathSegment("orders", "export");
        if (StringUtils.hasText(query)) {
            uri.query(query);
        }
        return exchangeBytes(uri, token);
    }

    public ResponseEntity<byte[]> importTemplate(String serverId, String token) {
        return exchangeBytes(server(serverId).pathSegment("orders", "import-template"), token);
    }

    public ResponseEntity<byte[]> downloadAttachment(String serverId, String orderId,
                                                     String attachmentId, String token) {
        return exchangeBytes(server(serverId).pathSegment("orders", orderId, "attachments", attachmentId), token);
    }

    public ResponseEntity<String> importOrders(String serverId, MultipartFile file, String token) {
        return postMultipart(server(serverId).pathSegment("orders", "import"), file, token);
    }

    public ResponseEntity<String> uploadAttachment(String serverId, String orderId,
                                                   MultipartFile file, String token) {
        return postMultipart(server(serverId).pathSegment("orders", orderId, "attachments"), file, token);
    }

    private ResponseEntity<byte[]> exchangeBytes(UriComponentsBuilder uri, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        try {
            return restTemplate.exchange(uri.build().encode().toUri(), HttpMethod.GET,
                    new HttpEntity<>(headers), byte[].class);
        } catch (ResourceAccessException ex) {
            throw new UpstreamException(HttpStatus.BAD_GATEWAY, "UPSTREAM_UNAVAILABLE", "无法连接 IBM i API");
        } catch (HttpStatusCodeException ex) {
            HttpStatus status = HttpStatus.resolve(ex.getStatusCode().value());
            throw new UpstreamException(status == null ? HttpStatus.BAD_GATEWAY : status,
                    "UPSTREAM_ERROR", ex.getResponseBodyAsString());
        }
    }

    private ResponseEntity<String> postMultipart(UriComponentsBuilder uri, MultipartFile file, String token) {
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        try {
            body.add("file", new ByteArrayResource(file.getBytes()) {
                @Override
                public String getFilename() {
                    return file.getOriginalFilename();
                }
            });
        } catch (IOException ex) {
            throw new UpstreamException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "无法读取上传文件");
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        try {
            return restTemplate.exchange(uri.build().encode().toUri(),
                    HttpMethod.POST, new HttpEntity<>(body, headers), String.class);
        } catch (ResourceAccessException ex) {
            throw new UpstreamException(HttpStatus.BAD_GATEWAY, "UPSTREAM_UNAVAILABLE", "无法连接 IBM i API");
        } catch (HttpStatusCodeException ex) {
            HttpStatus status = HttpStatus.resolve(ex.getStatusCode().value());
            throw new UpstreamException(status == null ? HttpStatus.BAD_GATEWAY : status,
                    "UPSTREAM_ERROR", ex.getResponseBodyAsString());
        }
    }

    public ResponseEntity<String> postPath(String path, String body, String token) {
        return exchange(HttpMethod.POST, base().path(path), token, body);
    }

    private UriComponentsBuilder base() {
        return UriComponentsBuilder.fromHttpUrl(properties.getBaseUrl());
    }

    private UriComponentsBuilder server(String serverId) {
        return base().path(API_PREFIX + "/servers").pathSegment(serverId);
    }

    private void addPaging(UriComponentsBuilder uri, Integer page, Integer size) {
        if (page != null) {
            uri.queryParam("page", page);
        }
        if (size != null) {
            uri.queryParam("size", size);
        }
    }

    private ResponseEntity<String> exchange(HttpMethod method, UriComponentsBuilder builder,
                                            String token, Object body) {
        URI uri = builder.build().encode().toUri();
        HttpHeaders headers = new HttpHeaders();
        headers.setAccept(Collections.singletonList(MediaType.APPLICATION_JSON));
        if (StringUtils.hasText(token)) {
            headers.setBearerAuth(token);
        }
        HttpEntity<?> entity;
        if (body == null) {
            entity = new HttpEntity<>(headers);
        } else {
            headers.setContentType(MediaType.APPLICATION_JSON);
            entity = new HttpEntity<>(body, headers);
        }
        try {
            return restTemplate.exchange(uri, method, entity, String.class);
        } catch (ResourceAccessException ex) {
            // Log only the I/O reason: the message never contains the token or body.
            log.warn("Upstream I/O error on {} {}: {}", method, uri.getPath(), ex.getMessage());
            throw new UpstreamException(HttpStatus.BAD_GATEWAY, "UPSTREAM_UNAVAILABLE", "无法连接 IBM i API");
        }
    }
}
