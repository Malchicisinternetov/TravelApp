package com.example.userservice;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/site-access")
public class SiteAccessController {
    public record Invitation(@NotBlank @Pattern(regexp = "[a-f0-9]{64}") String code) {}
    private final SiteAccessService service;

    public SiteAccessController(SiteAccessService service) { this.service = service; }

    @GetMapping("/check")
    public ResponseEntity<Void> check(@CookieValue(value = SiteAccessService.COOKIE, required = false) String token) {
        return ResponseEntity.status(service.allowed(token) ? 204 : 401).cacheControl(CacheControl.noStore()).build();
    }

    @PostMapping(value = "/accept", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Void> accept(@Valid @RequestBody Invitation invitation,
            @CookieValue(value = SiteAccessService.COOKIE, required = false) String previous) {
        var cookie = service.accept(invitation.code(), previous);
        var response = ResponseEntity.noContent().cacheControl(CacheControl.noStore());
        if (cookie != null) response.header(HttpHeaders.SET_COOKIE, cookie.toString());
        return response.build();
    }
}
