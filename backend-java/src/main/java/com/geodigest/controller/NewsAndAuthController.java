package com.geodigest.controller;

import com.geodigest.model.ArticleDigest;
import com.geodigest.model.User;
import com.geodigest.repository.ArticleDigestRepository;
import com.geodigest.repository.UserRepository;
import com.geodigest.security.JwtAuthInterceptor;
import com.geodigest.security.JwtService;
import com.geodigest.service.DigestService;
import com.geodigest.service.NodeWorkerClient;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import java.util.*;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
public class NewsAndAuthController {

    private final DigestService digestService;
    private final ArticleDigestRepository repository;
    private final UserRepository userRepository;
    private final BCryptPasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final NodeWorkerClient nodeWorkerClient;

    public NewsAndAuthController(
            DigestService digestService,
            ArticleDigestRepository repository,
            UserRepository userRepository,
            BCryptPasswordEncoder passwordEncoder,
            JwtService jwtService,
            NodeWorkerClient nodeWorkerClient
    ) {
        this.digestService = digestService;
        this.repository = repository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.nodeWorkerClient = nodeWorkerClient;
    }

    @PostMapping("/auth/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody Map<String, String> body) {
        String username = body.getOrDefault("username", "").trim();
        String password = body.getOrDefault("password", "");
        if (username.isEmpty() || password.isEmpty()) {
            return ResponseEntity.badRequest().body(Collections.singletonMap("msg", "Username and password required."));
        }
        if (userRepository.existsByUsername(username)) {
            return ResponseEntity.badRequest().body(Collections.singletonMap("msg", "User already exists."));
        }

        User user = userRepository.save(new User(username, passwordEncoder.encode(password)));
        return ResponseEntity.ok(authResponse(user));
    }

    @PostMapping("/auth/login")
    public ResponseEntity<Map<String, Object>> login(@RequestBody Map<String, String> body) {
        String username = body.getOrDefault("username", "").trim();
        String password = body.getOrDefault("password", "");

        Optional<User> found = userRepository.findByUsername(username);
        if (!found.isPresent() || !passwordEncoder.matches(password, found.get().getPasswordHash())) {
            return ResponseEntity.status(401).body(Collections.singletonMap("msg", "Invalid credentials."));
        }
        return ResponseEntity.ok(authResponse(found.get()));
    }

    @PostMapping("/news")
    public ResponseEntity<?> searchNews(@RequestBody Map<String, String> body) {
        String query = body.getOrDefault("query", "global").trim();
        if (query.isEmpty()) {
            return ResponseEntity.badRequest().body(Collections.singletonMap("msg", "Search query is required."));
        }
        try {
            List<Map<String, Object>> articles = nodeWorkerClient.fetchAnalyzedNews(query, 5);
            return ResponseEntity.ok(articles);
        } catch (Exception ex) {
            return ResponseEntity.status(502).body(
                    Collections.singletonMap("msg", "News & AI worker unavailable: " + ex.getMessage())
            );
        }
    }

    @GetMapping("/users/favorites")
    public ResponseEntity<Map<String, Object>> getFavorites(HttpServletRequest request) {
        Long userId = (Long) request.getAttribute(JwtAuthInterceptor.ATTR_USER_ID);
        List<ArticleDigest> saved = digestService.getDigestsForUser(userId);
        List<Map<String, Object>> mapped = new ArrayList<>();
        for (ArticleDigest d : saved) {
            Map<String, Object> item = new HashMap<>();
            item.put("_id", d.getId());
            item.put("id", d.getId());
            item.put("title", d.getTitle());
            item.put("summary", d.getSummary());
            item.put("url", d.getUrl());
            item.put("location", d.getLocationName());
            item.put("lat", d.getLatitude());
            item.put("lon", d.getLongitude());
            item.put("sentimentLabel", d.getSentimentLabel());
            mapped.add(item);
        }
        return ResponseEntity.ok(Collections.singletonMap("favorites", mapped));
    }

    @PostMapping("/users/favorites")
    public ResponseEntity<ArticleDigest> addFavorite(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request
    ) {
        Long userId = (Long) request.getAttribute(JwtAuthInterceptor.ATTR_USER_ID);
        String title = String.valueOf(body.getOrDefault("title", "Untitled"));
        String summary = String.valueOf(body.getOrDefault("summary", body.getOrDefault("description", "")));
        String url = String.valueOf(body.getOrDefault("url", ""));
        String location = String.valueOf(body.getOrDefault("location", "Global"));
        Double lat = body.get("lat") instanceof Number ? ((Number) body.get("lat")).doubleValue() : null;
        Double lon = body.get("lon") instanceof Number ? ((Number) body.get("lon")).doubleValue() : null;

        ArticleDigest saved = digestService.createDigestForUser(userId, title, summary, url, location, lat, lon);
        nodeWorkerClient.indexFavoriteForRag(userId, saved);
        return ResponseEntity.ok(saved);
    }

    @DeleteMapping("/users/favorites/{id}")
    public ResponseEntity<Map<String, String>> removeFavorite(
            @PathVariable Long id,
            HttpServletRequest request
    ) {
        Long userId = (Long) request.getAttribute(JwtAuthInterceptor.ATTR_USER_ID);
        Optional<ArticleDigest> owned = repository.findByIdAndUserId(id, userId);
        if (!owned.isPresent()) {
            return ResponseEntity.status(404).body(Collections.singletonMap("msg", "Favorite not found."));
        }
        repository.delete(owned.get());
        nodeWorkerClient.removeFavoriteFromRag(userId, id);
        return ResponseEntity.ok(Collections.singletonMap("msg", "Removed"));
    }

    @PostMapping("/users/ask")
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> ask(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request
    ) {
        Long userId = (Long) request.getAttribute(JwtAuthInterceptor.ATTR_USER_ID);
        String question = String.valueOf(body.getOrDefault("question", "")).trim();
        if (question.isEmpty()) {
            return ResponseEntity.badRequest().body(Collections.singletonMap("msg", "Question is required."));
        }

        List<Map<String, Object>> history = body.get("history") instanceof List
                ? (List<Map<String, Object>>) body.get("history")
                : Collections.emptyList();

        List<ArticleDigest> saved = digestService.getDigestsForUser(userId);
        if (saved.isEmpty()) {
            Map<String, Object> empty = new HashMap<>();
            empty.put("answer", "You have no saved articles yet. Star some articles first, then ask me about them!");
            empty.put("sourcesUsed", Collections.emptyList());
            return ResponseEntity.ok(empty);
        }

        try {
            Map<String, Object> ragResult = nodeWorkerClient.askRag(userId, question, history, saved);
            return ResponseEntity.ok(ragResult);
        } catch (Exception ex) {
            Map<String, Object> err = new HashMap<>();
            err.put("answer", "RAG service unavailable: " + ex.getMessage());
            err.put("sourcesUsed", Collections.emptyList());
            return ResponseEntity.status(502).body(err);
        }
    }

    private Map<String, Object> authResponse(User user) {
        Map<String, Object> res = new HashMap<>();
        res.put("token", jwtService.generateToken(user.getId(), user.getUsername()));
        Map<String, Object> userInfo = new HashMap<>();
        userInfo.put("id", user.getId());
        userInfo.put("username", user.getUsername());
        res.put("user", userInfo);
        return res;
    }
}
