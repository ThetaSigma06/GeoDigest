package com.geodigest.service;

import com.geodigest.model.ArticleDigest;
import com.geodigest.pattern.KeywordSentimentStrategy;
import com.geodigest.repository.ArticleDigestRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

class DigestServiceTest {

    private ArticleDigestRepository repository;
    private DigestService digestService;

    @BeforeEach
    void setUp() {
        repository = Mockito.mock(ArticleDigestRepository.class);
        digestService = new DigestService(repository, new KeywordSentimentStrategy());
    }

    @Test
    void createDigest_assignsPositiveSentimentAndCoordinates() {
        when(repository.save(any(ArticleDigest.class))).thenAnswer(inv -> inv.getArgument(0));

        ArticleDigest result = digestService.createDigest(
                "Tech innovation drives strong growth",
                "Market recovery and success in Mumbai",
                "https://example.com/news",
                "Mumbai"
        );

        assertEquals("POSITIVE", result.getSentimentLabel());
        assertTrue(result.getSentimentScore() > 0);
        assertEquals(19.0760, result.getLatitude(), 0.001);
        assertEquals(72.8777, result.getLongitude(), 0.001);
    }

    @Test
    void getTopTrending_ranksBySentimentIntensity() {
        ArticleDigest low = ArticleDigest.builder().title("Neutral").sentimentScore(0.1).build();
        ArticleDigest high = ArticleDigest.builder().title("Crisis").sentimentScore(-5.0).build();
        when(repository.findAll()).thenReturn(Arrays.asList(low, high));

        List<ArticleDigest> top = digestService.getTopTrending(1);
        assertEquals(1, top.size());
        assertEquals("Crisis", top.get(0).getTitle());
    }
}
