package com.geodigest.service;

import com.geodigest.model.ArticleDigest;
import com.geodigest.pattern.SentimentStrategy;
import com.geodigest.repository.ArticleDigestRepository;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * Core service for creating, ranking, and geo-resolving news digests.
 * Uses HashMap for O(1) coordinate lookup and PriorityQueue for top-sentiment ranking.
 */
@Service
public class DigestService {

    private final ArticleDigestRepository repository;
    private final SentimentStrategy sentimentStrategy;
    private final Map<String, double[]> geoCache = new HashMap<>();

    public DigestService(ArticleDigestRepository repository, SentimentStrategy sentimentStrategy) {
        this.repository = repository;
        this.sentimentStrategy = sentimentStrategy;
        // Seed common geo-coordinates for O(1) lookup
        geoCache.put("mumbai", new double[]{19.0760, 72.8777});
        geoCache.put("london", new double[]{51.5074, -0.1278});
        geoCache.put("new york", new double[]{40.7128, -74.0060});
        geoCache.put("tokyo", new double[]{35.6762, 139.6503});
        geoCache.put("india", new double[]{20.5937, 78.9629});
    }

    public ArticleDigest createDigest(String title, String summary, String url, String locationName) {
        return createDigestForUser(null, title, summary, url, locationName, null, null);
    }

    public ArticleDigest createDigestForUser(
            Long userId,
            String title,
            String summary,
            String url,
            String locationName,
            Double lat,
            Double lon
    ) {
        double score = sentimentStrategy.score(title + " " + (summary != null ? summary : ""));
        String label = sentimentStrategy.classify(score);
        double[] coords = (lat != null && lon != null) ? new double[]{lat, lon} : resolveCoordinates(locationName);

        ArticleDigest digest = ArticleDigest.builder()
                .userId(userId)
                .title(title)
                .summary(summary)
                .url(url)
                .locationName(locationName != null ? locationName : "Global")
                .latitude(coords[0])
                .longitude(coords[1])
                .sentimentScore(score)
                .sentimentLabel(label)
                .build();

        return repository.save(digest);
    }

    public List<ArticleDigest> getDigestsForUser(Long userId) {
        return repository.findByUserIdOrderByCreatedAtDesc(userId);
    }

    public List<ArticleDigest> getAllDigests() {
        return repository.findAll();
    }

    /**
     * Returns top K digests ranked by absolute sentiment intensity using a PriorityQueue.
     */
    public List<ArticleDigest> getTopTrending(int k) {
        List<ArticleDigest> all = repository.findAll();
        PriorityQueue<ArticleDigest> maxHeap = new PriorityQueue<>(
                Comparator.comparingDouble((ArticleDigest a) -> Math.abs(a.getSentimentScore())).reversed()
        );
        maxHeap.addAll(all);

        List<ArticleDigest> top = new ArrayList<>();
        while (!maxHeap.isEmpty() && top.size() < k) {
            top.add(maxHeap.poll());
        }
        return top;
    }

    private double[] resolveCoordinates(String locationName) {
        if (locationName == null) return new double[]{0.0, 0.0};
        return geoCache.getOrDefault(locationName.trim().toLowerCase(), new double[]{0.0, 0.0});
    }
}
