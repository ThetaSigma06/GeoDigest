package com.geodigest.model;

import javax.persistence.*;
import java.time.Instant;

/**
 * JPA Entity representing a sentiment-scored, geo-located news digest.
 * Uses the Builder design pattern for clean, immutable-style construction.
 */
@Entity
@Table(name = "article_digests")
public class ArticleDigest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long userId;

    @Column(nullable = false)
    private String title;

    @Column(length = 2000)
    private String summary;

    private String url;
    private String locationName;
    private double latitude;
    private double longitude;
    private double sentimentScore;
    private String sentimentLabel;
    private Instant createdAt;

    public ArticleDigest() {
        this.createdAt = Instant.now();
    }

    private ArticleDigest(Builder builder) {
        this.userId = builder.userId;
        this.title = builder.title;
        this.summary = builder.summary;
        this.url = builder.url;
        this.locationName = builder.locationName;
        this.latitude = builder.latitude;
        this.longitude = builder.longitude;
        this.sentimentScore = builder.sentimentScore;
        this.sentimentLabel = builder.sentimentLabel;
        this.createdAt = Instant.now();
    }

    public static Builder builder() {
        return new Builder();
    }

    public static class Builder {
        private Long userId;
        private String title;
        private String summary;
        private String url;
        private String locationName;
        private double latitude;
        private double longitude;
        private double sentimentScore;
        private String sentimentLabel;

        public Builder userId(Long userId) { this.userId = userId; return this; }
        public Builder title(String title) { this.title = title; return this; }
        public Builder summary(String summary) { this.summary = summary; return this; }
        public Builder url(String url) { this.url = url; return this; }
        public Builder locationName(String locationName) { this.locationName = locationName; return this; }
        public Builder latitude(double latitude) { this.latitude = latitude; return this; }
        public Builder longitude(double longitude) { this.longitude = longitude; return this; }
        public Builder sentimentScore(double sentimentScore) { this.sentimentScore = sentimentScore; return this; }
        public Builder sentimentLabel(String sentimentLabel) { this.sentimentLabel = sentimentLabel; return this; }

        public ArticleDigest build() {
            return new ArticleDigest(this);
        }
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public String getTitle() { return title; }
    public String getSummary() { return summary; }
    public String getUrl() { return url; }
    public String getLocationName() { return locationName; }
    public double getLatitude() { return latitude; }
    public double getLongitude() { return longitude; }
    public double getSentimentScore() { return sentimentScore; }
    public String getSentimentLabel() { return sentimentLabel; }
    public Instant getCreatedAt() { return createdAt; }
}
