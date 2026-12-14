package com.example.portal.config;

import org.junit.jupiter.api.Test;
import org.springframework.http.client.HttpComponentsClientHttpRequestFactory;
import org.springframework.web.client.RestTemplate;

import static org.assertj.core.api.Assertions.assertThat;

class RestTemplateConfigTest {

    @Test
    void usesApacheHttpClientSoUpstream401IsNotTurnedInto502() {
        RestTemplate restTemplate = new RestTemplateConfig().restTemplate();

        assertThat(restTemplate.getRequestFactory())
                .isInstanceOf(HttpComponentsClientHttpRequestFactory.class);
        assertThat(restTemplate.getErrorHandler())
                .isInstanceOf(PassThroughResponseErrorHandler.class);
    }
}
