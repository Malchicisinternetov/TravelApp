package com.example.expensesservice;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface ExpenseRepository extends JpaRepository<ExpenseEntity, Long> {
    List<ExpenseEntity> findByTripIdOrderBySpentOnDescIdDesc(Long tripId);
    List<ExpenseEntity> findTop60ByTripIdInAndCreatedAtIsNotNullAndCreatedByNotOrderByIdDesc(
            List<Long> tripIds, Long actor);
    List<ExpenseEntity> findByTripIdInAndStartsAtBetween(
            List<Long> tripIds, java.time.Instant from, java.time.Instant to);

    Optional<ExpenseEntity> findByIdAndTripId(Long id, Long tripId);
}
