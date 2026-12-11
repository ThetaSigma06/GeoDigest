package com.geodigest.service;

import com.geodigest.model.ArticleDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.*;

@Service
public class NodeWorkerClient {

    private final RestTemplate restTemplate;
    private final String nodeServiceUrl;

    public NodeWorkerClient(
            RestTemplate restTemplate,
            @Value("${geodigest.node-service.url:http://localhost:3001}") String nodeServiceUrl
    ) {
        this.restTemplate = restTemplate;
        this.nodeServiceUrl = nodeServiceUrl;
    }

    public List<Map<String, Object>> fetchAnalyzedNews(String query, int limit) {
        Map<String, Object> body = new HashMap<>();
        body.put("query", query);
        body.put("limit", limit);

        ResponseEntity<List<Map<String, Object>>> response = restTemplate.exchange(
                nodeServiceUrl + "/api/news",
                HttpMethod.POST,
                jsonEntity(body),
                new ParameterizedTypeReference<List<Map<String, Object>>>() {}
        );
        return response.getBody() != null ? response.getBody() : Collections.emptyList();
    }

    public void indexFavoriteForRag(Long userId, ArticleDigest digest) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("userId", String.valueOf(userId));
            body.put("articleId", String.valueOf(digest.getId()));
            body.put("title", digest.getTitle());
            body.put("summary", digest.getSummary());
            body.put("url", digest.getUrl());
            body.put("location", digest.getLocationName());

            restTemplate.postForEntity(nodeServiceUrl + "/api/rag/index", jsonEntity(body), Map.class);
        } catch (Exception ex) {
            // Non-fatal: PostgreSQL/JPA persistence succeeds even if vector worker is offline
        }
    }

    public void removeFavoriteFromRag(Long userId, Long articleId) {
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("userId", String.valueOf(userId));
            body.put("articleId", String.valueOf(articleId));

            restTemplate.exchange(
                    nodeServiceUrl + "/api/rag/index",
                    HttpMethod.DELETE,
                    jsonEntity(body),
                    Map.class
            );
        } catch (Exception ignored) {
        }
    }

    public Map<String, Object> askRag(
            Long userId,
            String question,
            List<Map<String, Object>> history,
            List<ArticleDigest> savedArticles
    ) {
        Map<String, Object> body = new HashMap<>();
        body.put("userId", String.valueOf(userId));
        body.put("question", question);
        body.put("history", history != null ? history : Collections.emptyList());

        List<Map<String, Object>> fallbackArticles = new ArrayList<>();
        for (ArticleDigest d : savedArticles) {
            Map<String, Object> item = new HashMap<>();
            item.put("title", d.getTitle());
            item.put("summary", d.getSummary());
            item.put("url", d.getUrl());
            item.put("location", d.getLocationName());
            fallbackArticles.add(item);
        }
        body.put("savedArticles", fallbackArticles);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                nodeServiceUrl + "/api/rag/ask",
                HttpMethod.POST,
                jsonEntity(body),
                new ParameterizedTypeReference<Map<String, Object>>() {}
        );
        return response.getBody() != null ? response.getBody() : Collections.emptyMap();
    }

    private HttpEntity<Map<String, Object>> jsonEntity(Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        return new HttpEntity<>(body, headers);
    }
}
