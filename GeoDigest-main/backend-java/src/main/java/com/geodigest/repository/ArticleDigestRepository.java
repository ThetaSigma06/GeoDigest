package com.geodigest.repository;

import com.geodigest.model.ArticleDigest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ArticleDigestRepository extends JpaRepository<ArticleDigest, Long> {
    List<ArticleDigest> findByLocationNameIgnoreCase(String locationName);
    List<ArticleDigest> findByUserIdOrderByCreatedAtDesc(Long userId);
    Optional<ArticleDigest> findByIdAndUserId(Long id, Long userId);
}
