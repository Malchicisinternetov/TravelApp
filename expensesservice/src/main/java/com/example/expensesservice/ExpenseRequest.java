package com.example.expensesservice;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record ExpenseRequest(
        @NotBlank @Size(max = 255) String description,
        LocalDate spentOn,
        @Positive Long paidBy,
        @NotNull @DecimalMin("0") @Digits(integer = 16, fraction = 3) BigDecimal amount,
        @NotNull @Pattern(regexp = "[A-Z]{3}") String currency,
        List<@NotNull @Positive Long> participantIds,
        List<@NotNull @Valid Share> shares,
        @Pattern(regexp = "EXPENSE|TRANSFER|EVENT") String kind,
        @Positive Long recipient,
        java.time.Instant startsAt,
        @Size(max = 100) String eventZone
) {
    public record Share(@NotNull @Positive Long userId,
                        @NotNull @DecimalMin("0") @Digits(integer = 16, fraction = 3) BigDecimal amount) {}
}
