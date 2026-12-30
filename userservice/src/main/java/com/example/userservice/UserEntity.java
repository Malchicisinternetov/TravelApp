package com.example.userservice;

import jakarta.persistence.*;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

import java.time.ZoneId;
import java.util.Currency;

@Setter
@Getter
@Table(name="users")
@Entity
public class UserEntity {
    @Id
    @Column(name="id")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name="timezone")
    private ZoneId timezone;

    @Column(name="currency")
    private Currency currency;

    @Column(name="name")
    @Size(max = 255)
    private String name;

    @JsonIgnore
    private String trustedAccess;
    @JsonIgnore
    private String otherAccess;
    @JsonIgnore
    private String mutedAlerts;
    @JsonIgnore
    private Integer reminderMinutes;
    @JsonIgnore
    @ElementCollection
    @CollectionTable(name = "user_whitelist", joinColumns = @JoinColumn(name = "user_id"),
            uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "trusted_id"}))
    @Column(name = "trusted_id")
    private java.util.Set<Long> whitelist = new java.util.HashSet<>();

    public String accessFor(Long actor) {
        String mode = whitelist.contains(actor) ? trustedAccess : otherAccess;
        return mode == null ? "DIRECT" : mode;
    }

    // Nullable for existing profiles created before registration was introduced.
    @JsonIgnore
    @Column(name = "username", unique = true, length = 50)
    private String username;

    @JsonIgnore
    @Column(name = "password_hash", length = 60)
    private String passwordHash;
    
    public UserEntity(Long id, ZoneId timezone, Currency currency, String name) {
        this.id = id;
        this.timezone = timezone;
        this.currency = currency;
        this.name = name;
    }

    public UserEntity() {}

}
