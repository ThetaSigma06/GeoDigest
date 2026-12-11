package com.geodigest.security;

import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class JwtServiceTest {

    private JwtService jwtService;

    @BeforeEach
    void setUp() {
        jwtService = new JwtService("test-secret-key-with-at-least-32-characters", 3600_000L);
    }

    @Test
    void generateAndParseToken_extractsUserIdAndUsername() {
        String token = jwtService.generateToken(42L, "tejas");

        assertNotNull(token);
        assertEquals(42L, jwtService.extractUserId(token));
        assertEquals("tejas", jwtService.extractUsername(token));
    }

    @Test
    void parseToken_throwsOnTamperedToken() {
        String token = jwtService.generateToken(1L, "alice") + "tampered";
        assertThrows(JwtException.class, () -> jwtService.parseToken(token));
    }
}
