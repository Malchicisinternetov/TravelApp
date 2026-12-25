package com.example.notificationservice;

import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.domain.Persistable;
import java.time.Instant;

@Entity
@Getter
@Setter
@Table(name = "reminder_deliveries")
public class ReminderDelivery implements Persistable<String> {
    @Id
    @Column(length = 64)
    private String id;
    @Column(nullable = false)
    private Long tripId;
    @Column(nullable = false)
    private Long userId;
    @Column(nullable = false)
    private Instant departureAt;
    private Instant sentAt;
    private Instant retryAt;

    @Transient
    @Getter(AccessLevel.NONE)
    @Setter(AccessLevel.NONE)
    private boolean newEntity = true;

    @Override
    public boolean isNew() {
        // An assigned ID must still use INSERT, never merge another worker's delivery state.
        return newEntity;
    }

    @PostLoad
    @PostPersist
    void markNotNew() {
        newEntity = false;
    }
}
