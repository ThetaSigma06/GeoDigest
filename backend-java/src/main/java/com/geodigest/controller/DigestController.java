package com.geodigest.controller;

import com.geodigest.model.ArticleDigest;
import com.geodigest.service.DigestService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/digests")
@CrossOrigin(origins = "*")
public class DigestController {

    private final DigestService digestService;

    public DigestController(DigestService digestService) {
        this.digestService = digestService;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, String>> health() {
        return ResponseEntity.ok(Collections.singletonMap("status", "UP"));
    }

    @GetMapping
    public ResponseEntity<List<ArticleDigest>> getAll() {
        return ResponseEntity.ok(digestService.getAllDigests());
    }

    @GetMapping("/top")
    public ResponseEntity<List<ArticleDigest>> getTopTrending(@RequestParam(defaultValue = "5") int limit) {
        return ResponseEntity.ok(digestService.getTopTrending(limit));
    }

    @PostMapping
    public ResponseEntity<ArticleDigest> create(@RequestBody Map<String, String> payload) {
        ArticleDigest created = digestService.createDigest(
                payload.getOrDefault("title", "Untitled"),
                payload.getOrDefault("summary", ""),
                payload.getOrDefault("url", ""),
                payload.getOrDefault("locationName", "Global")
        );
        return ResponseEntity.ok(created);
    }
}
