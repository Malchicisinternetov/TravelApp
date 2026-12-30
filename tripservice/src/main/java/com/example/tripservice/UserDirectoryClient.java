package com.example.tripservice;

import com.example.sharedlib.messaging.*;
import org.springframework.stereotype.Component;
import java.util.Map;
import static org.springframework.http.HttpStatus.*;

@Component
public class UserDirectoryClient {
    private final KafkaRpcClient rpc;
    public UserDirectoryClient(KafkaRpcClient rpc) { this.rpc = rpc; }
    public boolean requireExists(Long userId, String authorization) {
        try {
            var users = rpc.call("users", "POST", "/users/search", authorization, null, Map.of("query", userId.toString()));
            if (users == null || !users.isArray()) throw new TripException(SERVICE_UNAVAILABLE, "User service returned no response");
            for (var user : users) if (user.path("userId").asLong() == userId) {
                return switch (user.path("access").asString()) {
                    case "DIRECT" -> false;
                    case "INVITE" -> true;
                    default -> throw new TripException(FORBIDDEN, "Invitations are disabled");
                };
            }
            throw new TripException(NOT_FOUND, "User not found or invitations disabled");
        } catch (RpcException ex) {
            throw new TripException(ex.status() == 401 ? UNAUTHORIZED : SERVICE_UNAVAILABLE,
                    ex.status() == 401 ? "Invalid authentication" : "User service is unavailable");
        }
    }
}
