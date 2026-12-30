package com.example.tripservice;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

interface TripNoticeRepository extends JpaRepository<TripNotice, Long> {
    List<TripNotice> findByRecipientAndPendingTrueOrderByIdDesc(Long recipient);
    List<TripNotice> findTop60ByRecipientAndPendingFalseOrderByIdDesc(Long recipient);
    Optional<TripNotice> findByTripIdAndRecipientAndPendingTrue(Long tripId, Long recipient);
    List<TripNotice> findByTripIdAndPendingTrue(Long tripId);
    void deleteByTripIdAndPendingTrue(Long tripId);
    void deleteByTripIdAndActorAndPendingTrue(Long tripId, Long actor);
}
