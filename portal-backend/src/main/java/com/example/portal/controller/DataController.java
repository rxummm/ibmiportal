package com.example.portal.controller;

import com.example.portal.service.IbmiApiClient;
import com.example.portal.service.SessionCookieService;
import com.example.portal.exception.UpstreamException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import javax.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Authenticated data proxies. Every call needs the session cookie, whose JWT
 * is forwarded to the IBM i API as a Bearer token.
 */
@RestController
@RequestMapping("/portal/servers/{serverId}")
public class DataController {

    private final IbmiApiClient ibmiApiClient;
    private final SessionCookieService sessionCookieService;

    public DataController(IbmiApiClient ibmiApiClient, SessionCookieService sessionCookieService) {
        this.ibmiApiClient = ibmiApiClient;
        this.sessionCookieService = sessionCookieService;
    }

    @GetMapping("/ibmi/libraries")
    public ResponseEntity<String> libraries(@PathVariable String serverId, HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.libraries(serverId, token));
    }

    @GetMapping("/ibmi/{lib}/tables")
    public ResponseEntity<String> tables(@PathVariable String serverId, @PathVariable String lib,
                                         HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.tables(serverId, lib, token));
    }

    @GetMapping("/{lib}/{table}")
    public ResponseEntity<String> query(@PathVariable String serverId,
                                        @PathVariable String lib,
                                        @PathVariable String table,
                                        @RequestParam(required = false) Integer page,
                                        @RequestParam(required = false) Integer size,
                                        HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.query(serverId, lib, table, page, size, token));
    }

    @GetMapping("/orders")
    public ResponseEntity<String> orders(@PathVariable String serverId,
                                         @RequestParam Map<String, String> params,
                                         HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.orders(serverId, allowedParams(params), token));
    }

    @GetMapping("/orders/cursor")
    public ResponseEntity<String> ordersCursor(@PathVariable String serverId,
                                               @RequestParam Map<String, String> params,
                                               HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        String path = "/api/v1/servers/" + serverId + "/orders/cursor";
        return UpstreamResponses.passthrough(ibmiApiClient.getPath(path, allowedParams(params), token));
    }

    @DeleteMapping("/orders/{orderId}")
    public ResponseEntity<String> deleteOrder(@PathVariable String serverId,
                                              @PathVariable String orderId,
                                              HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        String path = "/api/v1/servers/" + serverId + "/orders/" + orderId;
        return UpstreamResponses.passthrough(ibmiApiClient.deletePath(path, token));
    }

    @PutMapping("/orders/{orderId}")
    public ResponseEntity<String> updateOrder(@PathVariable String serverId,
                                              @PathVariable String orderId,
                                              @RequestBody String body,
                                              HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        String path = "/api/v1/servers/" + serverId + "/orders/" + orderId;
        return UpstreamResponses.passthrough(ibmiApiClient.putPath(path, body, token));
    }

    @PostMapping("/orders/batch-delete")
    public ResponseEntity<String> batchDeleteOrders(@PathVariable String serverId,
                                                    @RequestBody String body,
                                                    HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        String path = "/api/v1/servers/" + serverId + "/orders/batch-delete";
        return UpstreamResponses.passthrough(ibmiApiClient.postPath(path, body, token));
    }

    @GetMapping("/orders/export")
    public ResponseEntity<byte[]> exportOrders(@PathVariable String serverId,
                                               @RequestParam Map<String, String> params,
                                               HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        String query = allowedParams(params).entrySet().stream()
                .map(entry -> entry.getKey() + "="
                        + java.net.URLEncoder.encode(entry.getValue(), java.nio.charset.StandardCharsets.UTF_8))
                .collect(java.util.stream.Collectors.joining("&"));

        ResponseEntity<byte[]> upstream = ibmiApiClient.exportOrders(serverId, query, token);
        return binary(upstream);
    }

    @GetMapping("/orders/import-template")
    public ResponseEntity<byte[]> importTemplate(@PathVariable String serverId, HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return binary(ibmiApiClient.importTemplate(serverId, token));
    }

    @GetMapping("/orders/{orderId}/history")
    public ResponseEntity<String> orderHistory(@PathVariable String serverId,
                                               @PathVariable String orderId,
                                               HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(
                ibmiApiClient.getPath(orderPath(serverId, orderId) + "/history", token));
    }

    @GetMapping("/orders/{orderId}/attachments")
    public ResponseEntity<String> attachments(@PathVariable String serverId,
                                              @PathVariable String orderId,
                                              HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(
                ibmiApiClient.getPath(orderPath(serverId, orderId) + "/attachments", token));
    }

    @PostMapping(value = "/orders/{orderId}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<String> uploadAttachment(@PathVariable String serverId,
                                                   @PathVariable String orderId,
                                                   @RequestParam("file") MultipartFile file,
                                                   HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        requireOrderId(orderId);
        return UpstreamResponses.passthrough(
                ibmiApiClient.uploadAttachment(serverId, orderId, file, token));
    }

    @GetMapping("/orders/{orderId}/attachments/{attachmentId}")
    public ResponseEntity<byte[]> downloadAttachment(@PathVariable String serverId,
                                                     @PathVariable String orderId,
                                                     @PathVariable String attachmentId,
                                                     HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        requireOrderId(orderId);
        if (attachmentId == null || attachmentId.isBlank()) {
            throw new UpstreamException(HttpStatus.BAD_REQUEST,
                    "INVALID_REQUEST", "attachmentId 不能为空");
        }
        return binary(ibmiApiClient.downloadAttachment(serverId, orderId, attachmentId, token));
    }

    @DeleteMapping("/orders/{orderId}/attachments/{attachmentId}")
    public ResponseEntity<String> deleteAttachment(@PathVariable String serverId,
                                                   @PathVariable String orderId,
                                                   @PathVariable String attachmentId,
                                                   HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        requireOrderId(orderId);
        if (attachmentId == null || attachmentId.isBlank()) {
            throw new UpstreamException(HttpStatus.BAD_REQUEST,
                    "INVALID_REQUEST", "attachmentId 不能为空");
        }
        return UpstreamResponses.passthrough(
                ibmiApiClient.deletePath(orderPath(serverId, orderId) + "/attachments/" + attachmentId, token));
    }

    private String orderPath(String serverId, String orderId) {
        requireOrderId(orderId);
        return "/api/v1/servers/" + serverId + "/orders/" + orderId;
    }

    private void requireOrderId(String orderId) {
        try {
            if (Integer.parseInt(orderId) <= 0) {
                throw new NumberFormatException();
            }
        } catch (NumberFormatException e) {
            throw new UpstreamException(HttpStatus.BAD_REQUEST,
                    "INVALID_REQUEST", "orderId 必须是正整数");
        }
    }

    private ResponseEntity<byte[]> binary(ResponseEntity<byte[]> upstream) {
        HttpHeaders headers = new HttpHeaders();
        if (upstream.getHeaders().getContentType() != null) {
            headers.setContentType(upstream.getHeaders().getContentType());
        }
        String disposition = upstream.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION);
        if (disposition != null) {
            headers.set(HttpHeaders.CONTENT_DISPOSITION, disposition);
        }
        return new ResponseEntity<>(upstream.getBody(), headers, upstream.getStatusCode());
    }

    @PostMapping(value = "/orders/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<String> importOrders(@PathVariable String serverId,
                                               @RequestParam("file") MultipartFile file,
                                               HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.importOrders(serverId, file, token));
    }

    @GetMapping("/calendar")
    public ResponseEntity<String> calendar(@PathVariable String serverId,
                                           @RequestParam String from,
                                           @RequestParam String to,
                                           HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        String path = "/api/v1/servers/" + serverId + "/calendar";
        return UpstreamResponses.passthrough(
                ibmiApiClient.getPath(path, Map.of("from", from, "to", to), token));
    }

    @PostMapping("/calendar/sync")
    public ResponseEntity<String> syncCalendar(@PathVariable String serverId,
                                               @RequestBody String body,
                                               HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        String path = "/api/v1/servers/" + serverId + "/calendar/sync";
        return UpstreamResponses.passthrough(ibmiApiClient.postPath(path, body, token));
    }

    @PostMapping("/calendar/event")
    public ResponseEntity<String> saveCalendarEvent(@PathVariable String serverId,
                                                    @RequestBody String body,
                                                    HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        String path = "/api/v1/servers/" + serverId + "/calendar/event";
        return UpstreamResponses.passthrough(ibmiApiClient.postPath(path, body, token));
    }

    private Map<String, String> allowedParams(Map<String, String> params) {
        Map<String, String> allowed = new LinkedHashMap<>();
        for (String key : List.of("page", "size", "status", "customerId", "orderId", "minAmount", "maxAmount")) {
            if (params.containsKey(key)) {
                allowed.put(key, params.get(key));
            }
        }
        return allowed;
    }

    @GetMapping("/customers")
    public ResponseEntity<String> customers(@PathVariable String serverId,
                                            @RequestParam(required = false) Integer page,
                                            @RequestParam(required = false) Integer size,
                                            HttpServletRequest request) {
        String token = sessionCookieService.requireToken(request);
        return UpstreamResponses.passthrough(ibmiApiClient.customers(serverId, page, size, token));
    }
}
