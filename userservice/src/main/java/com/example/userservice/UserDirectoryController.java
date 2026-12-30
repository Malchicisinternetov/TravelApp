package com.example.userservice;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;
import java.util.*;
import java.security.Principal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.data.domain.PageRequest;
import static org.springframework.http.HttpStatus.BAD_REQUEST;

@RestController
@Transactional(readOnly = true)
public class UserDirectoryController {
    public record Request(@NotEmpty @Size(max = 500) List<@NotNull @Positive Long> userIds) {}
    public record UserSummary(Long userId, String name) {}
    private final UserRepository users;

    public UserDirectoryController(UserRepository users) { this.users = users; }

    public record Search(@NotBlank @Size(max = 255) String query) {}
    public record Match(Long userId, String name, String access) {}
    public record Preferences(
            @NotNull @Pattern(regexp = "DIRECT|INVITE|BLOCK") String trustedAccess,
            @NotNull @Pattern(regexp = "DIRECT|INVITE|BLOCK") String otherAccess,
            @NotNull @Size(max = 500) Set<@NotNull @Positive Long> whitelist,
            @NotNull @Size(max = 12) Set<@NotNull @Pattern(regexp = "[A-Z_]{1,18}") String> muted,
            @Min(0) @Max(10080) int reminderMinutes) {}

    @PostMapping("/users/search")
    public List<Match> search(Principal principal, @Valid @RequestBody Search request) {
        Long actor = Long.valueOf(principal.getName());
        String term = request.query().strip();
        long id = -1;
        try { id = Long.parseLong(term); } catch (NumberFormatException ignored) {}
        return users.search(actor, id, term, PageRequest.of(0, 30)).stream()
                .map(u -> new Match(u.getId(), u.getName(), u.accessFor(actor))).toList();
    }

    @GetMapping("/users/{id}/settings/social")
    public Preferences preferences(@PathVariable Long id) {
        UserEntity user = users.findById(id).orElseThrow(() -> new UserNotFoundException(id));
        return new Preferences(Objects.requireNonNullElse(user.getTrustedAccess(), "DIRECT"),
                Objects.requireNonNullElse(user.getOtherAccess(), "DIRECT"), Set.copyOf(user.getWhitelist()),
                user.getMutedAlerts() == null || user.getMutedAlerts().isEmpty()
                        ? Set.of() : Set.of(user.getMutedAlerts().split(",")),
                Objects.requireNonNullElse(user.getReminderMinutes(), 60));
    }

    @PutMapping("/users/{id}/settings/social")
    @Transactional
    public Preferences update(@PathVariable Long id, @Valid @RequestBody Preferences prefs) {
        UserEntity user = users.findById(id).orElseThrow(() -> new UserNotFoundException(id));
        if (prefs.whitelist().contains(id) || users.findAllById(prefs.whitelist()).size() != prefs.whitelist().size())
            throw new AuthException(BAD_REQUEST, "Invalid whitelist");
        user.setTrustedAccess(prefs.trustedAccess());
        user.setOtherAccess(prefs.otherAccess());
        user.setMutedAlerts(String.join(",", prefs.muted()));
        user.setReminderMinutes(prefs.reminderMinutes());
        user.getWhitelist().clear();
        user.getWhitelist().addAll(prefs.whitelist());
        return prefs;
    }

    // Public display names only. Profile fields and login credentials remain private.
    @PostMapping("/users/directory")
    public List<UserSummary> lookup(Principal principal, @Valid @RequestBody Request request) {
        return users.findAllById(request.userIds()).stream()
                .filter(user -> user.getId().toString().equals(principal.getName())
                        || !"BLOCK".equals(user.accessFor(Long.valueOf(principal.getName()))))
                .map(user -> new UserSummary(user.getId(), user.getName())).toList();
    }
}
