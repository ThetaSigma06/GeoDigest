package com.geodigest.pattern;

/**
 * Strategy Pattern interface for pluggable sentiment analysis providers.
 */
public interface SentimentStrategy {
    double score(String text);

    default String classify(double score) {
        if (score > 0.1) return "POSITIVE";
        if (score < -0.1) return "NEGATIVE";
        return "NEUTRAL";
    }
}
