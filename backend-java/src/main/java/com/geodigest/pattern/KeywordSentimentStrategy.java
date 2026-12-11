package com.geodigest.pattern;

import org.springframework.stereotype.Component;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * Default keyword-based SentimentStrategy implementation using HashSet for O(1) lookups.
 */
@Component
public class KeywordSentimentStrategy implements SentimentStrategy {

    private static final Set<String> POSITIVE_WORDS = new HashSet<>(Arrays.asList(
            "growth", "breakthrough", "success", "gain", "innovation", "peace", "recovery", "surge"
    ));

    private static final Set<String> NEGATIVE_WORDS = new HashSet<>(Arrays.asList(
            "crisis", "crash", "decline", "conflict", "loss", "threat", "recession", "war"
    ));

    @Override
    public double score(String text) {
        if (text == null || text.trim().isEmpty()) {
            return 0.0;
        }
        String[] tokens = text.toLowerCase().split("\\W+");
        int balance = 0;
        for (String token : tokens) {
            if (POSITIVE_WORDS.contains(token)) balance++;
            else if (NEGATIVE_WORDS.contains(token)) balance--;
        }
        return tokens.length == 0 ? 0.0 : (double) balance / Math.max(tokens.length, 1) * 10.0;
    }
}
