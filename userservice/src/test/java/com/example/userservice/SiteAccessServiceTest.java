package com.example.userservice;

import com.example.sharedlib.redis.RedisStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import java.util.List;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.http.HttpStatus.*;

@ExtendWith(MockitoExtension.class)
class SiteAccessServiceTest {
    @Mock RedisStore redis;
    SiteAccessService service;

    @BeforeEach void setup() { service = new SiteAccessService(redis, true, 604800, true); }

    @Test void disabledModeKeepsTheWebsiteOpenAndRejectsInvitations() {
        var open = new SiteAccessService(redis, false, 604800, false);
        assertThat(open.allowed(null)).isTrue();
        assertThatThrownBy(() -> open.accept("a".repeat(64), null)).isInstanceOfSatisfying(AuthException.class,
                ex -> assertThat(ex.getStatus()).isEqualTo(NOT_FOUND));
        verifyNoInteractions(redis);
    }

    @Test void invalidCredentialsAreRejectedWithoutRedis() {
        for (String token : new String[]{null, "", "forged", "a".repeat(65)}) assertThat(service.allowed(token)).isFalse();
        assertThatThrownBy(() -> service.accept("forged", null)).isInstanceOfSatisfying(AuthException.class,
                ex -> assertThat(ex.getStatus()).isEqualTo(FORBIDDEN));
        verifyNoInteractions(redis);
    }

    @Test void sessionRequiresAnActiveGrantAndRevocationTakesEffectImmediately() {
        String token = "a".repeat(64), id = "b".repeat(64);
        when(redis.get(startsWith("site:session:"))).thenReturn(id);
        when(redis.get("site:grant:" + id)).thenReturn("1", null);
        assertThat(service.allowed(token)).isTrue();
        assertThat(service.allowed(token)).isFalse();
    }

    @Test void redemptionCreatesASecureCookieAndNeverStoresRawCredentials() {
        String code = "a".repeat(64);
        when(redis.eval(anyString(), anyList(), anyList())).thenAnswer(invocation -> {
            List<String> keys = invocation.getArgument(1);
            assertThat(keys).allMatch(key -> !key.endsWith(code));
            return 1L;
        });
        var cookie = service.accept(code, null);
        assertThat(cookie.getValue()).matches("[a-f0-9]{64}").isNotEqualTo(code);
        assertThat(cookie.toString()).contains("HttpOnly", "Secure", "SameSite=Lax", "Max-Age=604800", "Path=/");
        verify(redis).eval(anyString(), argThat(keys -> keys.stream().noneMatch(key -> key.endsWith(cookie.getValue()))),
                argThat(args -> !args.contains(code) && !args.contains(cookie.getValue())));
    }

    @Test void usedOrExpiredInvitationsNeverCreateACookie() {
        when(redis.eval(anyString(), anyList(), anyList())).thenReturn(0L);
        assertThatThrownBy(() -> service.accept("a".repeat(64), null)).isInstanceOfSatisfying(AuthException.class,
                ex -> assertThat(ex.getStatus()).isEqualTo(FORBIDDEN));
    }

    @Test void anAdmittedBrowserDoesNotConsumeAnotherPersonsInvitation() {
        when(redis.get(startsWith("site:session:"))).thenReturn("b".repeat(64));
        when(redis.get(startsWith("site:grant:"))).thenReturn("1");
        assertThat(service.accept("c".repeat(64), "a".repeat(64))).isNull();
        verify(redis, never()).eval(anyString(), anyList(), anyList());
    }

    @Test void redisFailureDoesNotAdmitAnyone() {
        when(redis.get(anyString())).thenThrow(new IllegalStateException("backend details"));
        assertThatThrownBy(() -> service.allowed("a".repeat(64))).isInstanceOfSatisfying(AuthException.class,
                ex -> assertThat(ex.getStatus()).isEqualTo(SERVICE_UNAVAILABLE));
        when(redis.eval(anyString(), anyList(), anyList())).thenThrow(new IllegalStateException("backend details"));
        assertThatThrownBy(() -> service.accept("a".repeat(64), null)).isInstanceOfSatisfying(AuthException.class,
                ex -> assertThat(ex.getStatus()).isEqualTo(SERVICE_UNAVAILABLE));
    }

    @Test void unreasonableSessionDurationsAreRejected() {
        assertThatThrownBy(() -> new SiteAccessService(redis, true, 30, true)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new SiteAccessService(redis, true, 2592001, true)).isInstanceOf(IllegalArgumentException.class);
    }
}
