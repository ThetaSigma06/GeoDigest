package com.geodigest.controller;

import com.geodigest.model.ArticleDigest;
import com.geodigest.model.User;
import com.geodigest.repository.ArticleDigestRepository;
import com.geodigest.repository.UserRepository;
import com.geodigest.security.JwtAuthInterceptor;
import com.geodigest.security.JwtService;
import com.geodigest.service.DigestService;
import com.geodigest.service.NodeWorkerClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class NewsAndAuthControllerTest {

    private DigestService digestService;
    private ArticleDigestRepository repository;
    private UserRepository userRepository;
    private BCryptPasswordEncoder passwordEncoder;
    private JwtService jwtService;
    private NodeWorkerClient nodeWorkerClient;
    private NewsAndAuthController controller;

    @BeforeEach
    void setUp() {
        digestService = Mockito.mock(DigestService.class);
        repository = Mockito.mock(ArticleDigestRepository.class);
        userRepository = Mockito.mock(UserRepository.class);
        passwordEncoder = new BCryptPasswordEncoder();
        jwtService = new JwtService("test-secret-key-with-at-least-32-characters", 3600_000L);
        nodeWorkerClient = Mockito.mock(NodeWorkerClient.class);

        controller = new NewsAndAuthController(
                digestService, repository, userRepository, passwordEncoder, jwtService, nodeWorkerClient
        );
    }

    @Test
    void register_createsUserAndReturnsJwt() {
        when(userRepository.existsByUsername("alice")).thenReturn(false);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        Map<String, String> body = new HashMap<>();
        body.put("username", "alice");
        body.put("password", "secret123");

        ResponseEntity<Map<String, Object>> res = controller.register(body);
        assertEquals(200, res.getStatusCodeValue());
        assertNotNull(res.getBody().get("token"));
        verify(userRepository).save(any(User.class));
    }

    @Test
    void login_rejectsInvalidPassword() {
        User stored = new User("alice", passwordEncoder.encode("correct-pass"));
        when(userRepository.findByUsername("alice")).thenReturn(Optional.of(stored));

        Map<String, String> body = new HashMap<>();
        body.put("username", "alice");
        body.put("password", "wrong-pass");

        ResponseEntity<Map<String, Object>> res = controller.login(body);
        assertEquals(401, res.getStatusCodeValue());
    }

    @Test
    void addFavorite_savesDigestAndIndexesInRagWorker() {
        ArticleDigest saved = ArticleDigest.builder()
                .userId(7L)
                .title("AI News")
                .summary("Summary")
                .locationName("London")
                .build();
        when(digestService.createDigestForUser(eq(7L), anyString(), anyString(), anyString(), anyString(), any(), any()))
                .thenReturn(saved);

        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setAttribute(JwtAuthInterceptor.ATTR_USER_ID, 7L);

        Map<String, Object> body = new HashMap<>();
        body.put("title", "AI News");
        body.put("summary", "Summary");
        body.put("url", "https://example.com");
        body.put("location", "London");

        ResponseEntity<ArticleDigest> res = controller.addFavorite(body, req);
        assertEquals(200, res.getStatusCodeValue());
        assertEquals("AI News", res.getBody().getTitle());
        verify(nodeWorkerClient).indexFavoriteForRag(7L, saved);
    }

    @Test
    void ask_forwardsMultiTurnHistoryToRagWorker() {
        ArticleDigest saved = ArticleDigest.builder().userId(7L).title("Climate Summit").build();
        when(digestService.getDigestsForUser(7L)).thenReturn(Collections.singletonList(saved));

        Map<String, Object> ragRes = new HashMap<>();
        ragRes.put("answer", "Based on [Article 1], the summit focused on clean energy.");
        ragRes.put("sourcesUsed", Collections.singletonList(1));
        when(nodeWorkerClient.askRag(eq(7L), eq("What was discussed?"), anyList(), anyList())).thenReturn(ragRes);

        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setAttribute(JwtAuthInterceptor.ATTR_USER_ID, 7L);

        Map<String, Object> body = new HashMap<>();
        body.put("question", "What was discussed?");
        body.put("history", Collections.emptyList());

        ResponseEntity<Map<String, Object>> res = controller.ask(body, req);
        assertEquals(200, res.getStatusCodeValue());
        assertEquals("Based on [Article 1], the summit focused on clean energy.", res.getBody().get("answer"));
    }
}
