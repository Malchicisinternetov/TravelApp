package com.example.tripservice;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

@Entity
@Getter
@NoArgsConstructor
@Table(indexes = {@Index(columnList = "recipient, pending, id"), @Index(columnList = "trip_id, pending")})
public class TripNotice {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long recipient;
    private Long actor;
    @Column(name = "trip_id")
    private Long tripId;
    private String tripName;
    private String kind;
    @Enumerated(EnumType.STRING)
    private TripRole role;
    private boolean pending;
    private Instant createdAt;

    TripNotice(TripEntity trip, Long recipient, Long actor, String kind, TripRole role) {
        this.tripId = trip.getId();
        this.tripName = trip.getName();
        this.recipient = recipient;
        this.actor = actor;
        this.kind = kind;
        this.role = role;
        this.pending = kind.equals("INVITE");
        this.createdAt = Instant.now();
    }
}
