CREATE TABLE IF NOT EXISTS `v2_user_preference` (
    `user_id` int NOT NULL,
    `panel` varchar(5) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    `preferences` json NOT NULL,
    `revision` bigint unsigned NOT NULL,
    PRIMARY KEY (`user_id`, `panel`),
    CONSTRAINT `fk_preference_user` FOREIGN KEY (`user_id`) REFERENCES `v2_user` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
