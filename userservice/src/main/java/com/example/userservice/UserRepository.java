package com.example.userservice;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface UserRepository extends JpaRepository<UserEntity, Long> {
    @org.springframework.data.jpa.repository.Query("""
            select u from UserEntity u where u.id <> :actor
            and (u.id = :id or locate(lower(:term), lower(u.name)) > 0)
            and (case when :actor member of u.whitelist then coalesce(u.trustedAccess, 'DIRECT')
                      else coalesce(u.otherAccess, 'DIRECT') end) <> 'BLOCK'
            order by case when u.id = :id then 0 else 1 end, u.id
            """)
    java.util.List<UserEntity> search(Long actor, Long id, String term, org.springframework.data.domain.Pageable page);

    Optional<UserEntity> findByUsername(String username);
    boolean existsByUsername(String username);
}
