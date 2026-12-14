package com.example.portal.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.HttpComponentsClientHttpRequestFactory;
import org.springframework.web.client.RestTemplate;

@Configuration
public class RestTemplateConfig {

    /**
     * Apache HttpClient is used instead of the JDK HttpURLConnection:
     * HttpURLConnection throws HttpRetryException when a POST with a body
     * receives a 401, which would turn a clean upstream 401 into a 502.
     */
    @Bean
    public RestTemplate restTemplate() {
        HttpComponentsClientHttpRequestFactory factory = new HttpComponentsClientHttpRequestFactory();
        factory.setConnectTimeout(5000);
        factory.setReadTimeout(30000);

        RestTemplate restTemplate = new RestTemplate(factory);
        // The BFF forwards upstream status codes and bodies as-is, so 4xx/5xx
        // responses must not be turned into exceptions by RestTemplate.
        restTemplate.setErrorHandler(new PassThroughResponseErrorHandler());
        return restTemplate;
    }
}
