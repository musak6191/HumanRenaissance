-- CreateTable
CREATE TABLE `registrations` (
    `id` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `password_hash` VARCHAR(191) NOT NULL,
    `account_type` VARCHAR(191) NOT NULL DEFAULT 'commissioner',

    UNIQUE INDEX `registrations_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `password_reset_tokens` (
    `id` VARCHAR(191) NOT NULL,
    `token_hash` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `password_reset_tokens_token_hash_key`(`token_hash`),
    INDEX `password_reset_tokens_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `push_subscriptions` (
    `id` VARCHAR(191) NOT NULL,
    `endpoint` VARCHAR(512) NOT NULL,
    `p256dh` VARCHAR(191) NOT NULL,
    `auth` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `push_subscriptions_endpoint_key`(`endpoint`),
    INDEX `push_subscriptions_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `artists` (
    `id` VARCHAR(191) NOT NULL,
    `surname` VARCHAR(191) NULL,
    `family_name` VARCHAR(191) NULL,
    `biography` VARCHAR(191) NULL,
    `city` VARCHAR(191) NULL,
    `zip_code` VARCHAR(191) NULL,
    `country` VARCHAR(191) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `artist_portfolio_pictures` (
    `id` VARCHAR(191) NOT NULL,
    `artist_id` VARCHAR(191) NOT NULL,
    `object_key` LONGTEXT NOT NULL,
    `position` INTEGER NOT NULL,
    `alt_text` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `artist_portfolio_pictures_artist_id_position_idx`(`artist_id`, `position`),
    UNIQUE INDEX `artist_portfolio_pictures_artist_id_position_key`(`artist_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commissioners` (
    `id` VARCHAR(191) NOT NULL,
    `surname` VARCHAR(191) NULL,
    `family_name` VARCHAR(191) NULL,
    `biography` VARCHAR(191) NULL,
    `city` VARCHAR(191) NULL,
    `zip_code` VARCHAR(191) NULL,
    `country` VARCHAR(191) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `retainers` (
    `id` VARCHAR(191) NOT NULL,
    `commissioner_id` VARCHAR(191) NOT NULL,
    `art_group_id` VARCHAR(191) NOT NULL,
    `prompt` VARCHAR(191) NOT NULL,
    `budget` DOUBLE NOT NULL,
    `timeline` VARCHAR(191) NULL,
    `cadence` VARCHAR(191) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `approved_at` DATETIME(3) NULL,
    `approved_by_id` VARCHAR(191) NULL,
    `next_cycle_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `retainers_commissioner_id_idx`(`commissioner_id`),
    INDEX `retainers_art_group_id_active_idx`(`art_group_id`, `active`),
    INDEX `retainers_active_next_cycle_at_idx`(`active`, `next_cycle_at`),
    INDEX `retainers_approved_by_id_idx`(`approved_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `retainer_cycles` (
    `id` VARCHAR(191) NOT NULL,
    `retainer_id` VARCHAR(191) NOT NULL,
    `commission_id` VARCHAR(191) NULL,
    `cycle_number` INTEGER NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'OFFERING',
    `current_artist_id` VARCHAR(191) NULL,

    UNIQUE INDEX `retainer_cycles_commission_id_key`(`commission_id`),
    INDEX `retainer_cycles_retainer_id_status_idx`(`retainer_id`, `status`),
    INDEX `retainer_cycles_current_artist_id_idx`(`current_artist_id`),
    UNIQUE INDEX `retainer_cycles_retainer_id_cycle_number_key`(`retainer_id`, `cycle_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `retainer_cycle_offers` (
    `id` VARCHAR(191) NOT NULL,
    `cycle_id` VARCHAR(191) NOT NULL,
    `artist_id` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `offered_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `responded_at` DATETIME(3) NULL,

    INDEX `retainer_cycle_offers_artist_id_status_idx`(`artist_id`, `status`),
    UNIQUE INDEX `retainer_cycle_offers_cycle_id_artist_id_key`(`cycle_id`, `artist_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commissions` (
    `id` VARCHAR(191) NOT NULL,
    `commissioner_id` VARCHAR(191) NOT NULL,
    `prompt` VARCHAR(191) NOT NULL,
    `budget` DOUBLE NULL,
    `timeline` VARCHAR(191) NULL,
    `started` BOOLEAN NOT NULL DEFAULT false,
    `fusion_commission` BOOLEAN NOT NULL DEFAULT false,
    `entered_at` DATETIME(3) NOT NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,

    INDEX `commissions_commissioner_id_idx`(`commissioner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commission_tasks` (
    `id` VARCHAR(191) NOT NULL,
    `commission_id` VARCHAR(191) NOT NULL,
    `text` VARCHAR(191) NOT NULL,
    `completed` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `commission_tasks_commission_id_created_at_idx`(`commission_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commission_artists` (
    `commission_id` VARCHAR(191) NOT NULL,
    `artist_id` VARCHAR(191) NOT NULL,

    INDEX `commission_artists_artist_id_idx`(`artist_id`),
    PRIMARY KEY (`commission_id`, `artist_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commission_applicants` (
    `commission_id` VARCHAR(191) NOT NULL,
    `artist_id` VARCHAR(191) NOT NULL,

    INDEX `commission_applicants_artist_id_idx`(`artist_id`),
    PRIMARY KEY (`commission_id`, `artist_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commission_declined_applicants` (
    `commission_id` VARCHAR(191) NOT NULL,
    `artist_id` VARCHAR(191) NOT NULL,

    INDEX `commission_declined_applicants_artist_id_idx`(`artist_id`),
    PRIMARY KEY (`commission_id`, `artist_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commission_art_groups` (
    `commission_id` VARCHAR(191) NOT NULL,
    `art_group_id` VARCHAR(191) NOT NULL,

    INDEX `commission_art_groups_art_group_id_commission_id_idx`(`art_group_id`, `commission_id`),
    PRIMARY KEY (`commission_id`, `art_group_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `art_groups` (
    `id` VARCHAR(191) NOT NULL,
    `owner_id` VARCHAR(191) NULL,
    `art_style` VARCHAR(191) NOT NULL,
    `visibility` VARCHAR(191) NOT NULL,
    `logo` LONGTEXT NULL,
    `artboard` LONGTEXT NULL,
    `home_latitude` DOUBLE NOT NULL DEFAULT 51.5072,
    `home_longitude` DOUBLE NOT NULL DEFAULT -0.1276,
    `members_can_edit_board` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `art_groups_art_style_key`(`art_style`),
    INDEX `art_groups_owner_id_idx`(`owner_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `art_group_interests` (
    `art_group_id` VARCHAR(191) NOT NULL,
    `interest` VARCHAR(191) NOT NULL,
    `position` INTEGER NOT NULL,

    UNIQUE INDEX `art_group_interests_art_group_id_interest_key`(`art_group_id`, `interest`),
    PRIMARY KEY (`art_group_id`, `position`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `art_group_artists` (
    `art_group_id` VARCHAR(191) NOT NULL,
    `artist_id` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `art_group_artists_artist_id_key`(`artist_id`),
    INDEX `art_group_artists_artist_id_idx`(`artist_id`),
    PRIMARY KEY (`art_group_id`, `artist_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `commission_completion_credits` (
    `commission_id` VARCHAR(191) NOT NULL,
    `art_group_id` VARCHAR(191) NOT NULL,

    INDEX `commission_completion_credits_art_group_id_commission_id_idx`(`art_group_id`, `commission_id`),
    PRIMARY KEY (`commission_id`, `art_group_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `art_group_wars` (
    `id` VARCHAR(191) NOT NULL,
    `challenger_art_group_id` VARCHAR(191) NOT NULL,
    `challenged_art_group_id` VARCHAR(191) NOT NULL,
    `started_at` DATETIME(3) NOT NULL,
    `ends_at` DATETIME(3) NOT NULL,
    `completed_at` DATETIME(3) NULL,
    `challenger_score` INTEGER NULL,
    `challenged_score` INTEGER NULL,
    `winner_art_group_id` VARCHAR(191) NULL,

    INDEX `art_group_wars_challenger_art_group_id_started_at_idx`(`challenger_art_group_id`, `started_at`),
    INDEX `art_group_wars_challenged_art_group_id_started_at_idx`(`challenged_art_group_id`, `started_at`),
    INDEX `art_group_wars_ends_at_completed_at_idx`(`ends_at`, `completed_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `art_group_active_wars` (
    `art_group_id` VARCHAR(191) NOT NULL,
    `war_id` VARCHAR(191) NOT NULL,

    INDEX `art_group_active_wars_war_id_idx`(`war_id`),
    PRIMARY KEY (`art_group_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `art_group_join_requests` (
    `art_group_id` VARCHAR(191) NOT NULL,
    `artist_id` VARCHAR(191) NOT NULL,
    `requested_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `art_group_join_requests_artist_id_idx`(`artist_id`),
    PRIMARY KEY (`art_group_id`, `artist_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `artscape_strokes` (
    `id` VARCHAR(191) NOT NULL,
    `art_group_id` VARCHAR(191) NOT NULL,
    `author_id` VARCHAR(191) NOT NULL,
    `points` LONGTEXT NOT NULL,
    `color` VARCHAR(191) NOT NULL,
    `min_lat` DOUBLE NOT NULL,
    `max_lat` DOUBLE NOT NULL,
    `min_lon` DOUBLE NOT NULL,
    `max_lon` DOUBLE NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `artscape_strokes_art_group_id_idx`(`art_group_id`),
    INDEX `artscape_strokes_min_lat_max_lat_idx`(`min_lat`, `max_lat`),
    INDEX `artscape_strokes_min_lon_max_lon_idx`(`min_lon`, `max_lon`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `chats` (
    `id` VARCHAR(191) NOT NULL,
    `artist_id` VARCHAR(191) NOT NULL,
    `commissioner_id` VARCHAR(191) NOT NULL,
    `commission_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL,
    `last_message_at` DATETIME(3) NULL,

    UNIQUE INDEX `chats_commission_id_key`(`commission_id`),
    INDEX `chats_artist_id_idx`(`artist_id`),
    INDEX `chats_commissioner_id_idx`(`commissioner_id`),
    INDEX `chats_last_message_at_id_idx`(`last_message_at`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `chat_reads` (
    `chat_id` VARCHAR(191) NOT NULL,
    `participant_id` VARCHAR(191) NOT NULL,
    `last_read_at` DATETIME(3) NOT NULL,
    `last_read_message_id` VARCHAR(191) NULL,

    INDEX `chat_reads_participant_id_idx`(`participant_id`),
    PRIMARY KEY (`chat_id`, `participant_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `messages` (
    `id` VARCHAR(191) NOT NULL,
    `chat_id` VARCHAR(191) NOT NULL,
    `sender_id` VARCHAR(191) NOT NULL,
    `sender_type` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `offer_status` VARCHAR(191) NULL,
    `content` VARCHAR(191) NULL,
    `picture` LONGTEXT NULL,
    `speech_memo` VARCHAR(191) NULL,
    `sent_at` DATETIME(3) NOT NULL,

    INDEX `messages_chat_id_sent_at_idx`(`chat_id`, `sent_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `price_offer_responses` (
    `message_id` VARCHAR(191) NOT NULL,
    `participant_id` VARCHAR(191) NOT NULL,
    `response` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `price_offer_responses_participant_id_idx`(`participant_id`),
    PRIMARY KEY (`message_id`, `participant_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `registrations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `push_subscriptions` ADD CONSTRAINT `push_subscriptions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `registrations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `artist_portfolio_pictures` ADD CONSTRAINT `artist_portfolio_pictures_artist_id_fkey` FOREIGN KEY (`artist_id`) REFERENCES `artists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retainers` ADD CONSTRAINT `retainers_commissioner_id_fkey` FOREIGN KEY (`commissioner_id`) REFERENCES `commissioners`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retainers` ADD CONSTRAINT `retainers_art_group_id_fkey` FOREIGN KEY (`art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retainers` ADD CONSTRAINT `retainers_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `registrations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retainer_cycles` ADD CONSTRAINT `retainer_cycles_retainer_id_fkey` FOREIGN KEY (`retainer_id`) REFERENCES `retainers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retainer_cycles` ADD CONSTRAINT `retainer_cycles_commission_id_fkey` FOREIGN KEY (`commission_id`) REFERENCES `commissions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retainer_cycles` ADD CONSTRAINT `retainer_cycles_current_artist_id_fkey` FOREIGN KEY (`current_artist_id`) REFERENCES `artists`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retainer_cycle_offers` ADD CONSTRAINT `retainer_cycle_offers_cycle_id_fkey` FOREIGN KEY (`cycle_id`) REFERENCES `retainer_cycles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retainer_cycle_offers` ADD CONSTRAINT `retainer_cycle_offers_artist_id_fkey` FOREIGN KEY (`artist_id`) REFERENCES `artists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commissions` ADD CONSTRAINT `commissions_commissioner_id_fkey` FOREIGN KEY (`commissioner_id`) REFERENCES `commissioners`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_tasks` ADD CONSTRAINT `commission_tasks_commission_id_fkey` FOREIGN KEY (`commission_id`) REFERENCES `commissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_artists` ADD CONSTRAINT `commission_artists_commission_id_fkey` FOREIGN KEY (`commission_id`) REFERENCES `commissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_artists` ADD CONSTRAINT `commission_artists_artist_id_fkey` FOREIGN KEY (`artist_id`) REFERENCES `artists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_applicants` ADD CONSTRAINT `commission_applicants_commission_id_fkey` FOREIGN KEY (`commission_id`) REFERENCES `commissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_applicants` ADD CONSTRAINT `commission_applicants_artist_id_fkey` FOREIGN KEY (`artist_id`) REFERENCES `artists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_declined_applicants` ADD CONSTRAINT `commission_declined_applicants_commission_id_fkey` FOREIGN KEY (`commission_id`) REFERENCES `commissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_declined_applicants` ADD CONSTRAINT `commission_declined_applicants_artist_id_fkey` FOREIGN KEY (`artist_id`) REFERENCES `artists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_art_groups` ADD CONSTRAINT `commission_art_groups_commission_id_fkey` FOREIGN KEY (`commission_id`) REFERENCES `commissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_art_groups` ADD CONSTRAINT `commission_art_groups_art_group_id_fkey` FOREIGN KEY (`art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_groups` ADD CONSTRAINT `art_groups_owner_id_fkey` FOREIGN KEY (`owner_id`) REFERENCES `registrations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_interests` ADD CONSTRAINT `art_group_interests_art_group_id_fkey` FOREIGN KEY (`art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_artists` ADD CONSTRAINT `art_group_artists_art_group_id_fkey` FOREIGN KEY (`art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_artists` ADD CONSTRAINT `art_group_artists_artist_id_fkey` FOREIGN KEY (`artist_id`) REFERENCES `artists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_completion_credits` ADD CONSTRAINT `commission_completion_credits_commission_id_fkey` FOREIGN KEY (`commission_id`) REFERENCES `commissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commission_completion_credits` ADD CONSTRAINT `commission_completion_credits_art_group_id_fkey` FOREIGN KEY (`art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_wars` ADD CONSTRAINT `art_group_wars_challenger_art_group_id_fkey` FOREIGN KEY (`challenger_art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_wars` ADD CONSTRAINT `art_group_wars_challenged_art_group_id_fkey` FOREIGN KEY (`challenged_art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_wars` ADD CONSTRAINT `art_group_wars_winner_art_group_id_fkey` FOREIGN KEY (`winner_art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_active_wars` ADD CONSTRAINT `art_group_active_wars_art_group_id_fkey` FOREIGN KEY (`art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_active_wars` ADD CONSTRAINT `art_group_active_wars_war_id_fkey` FOREIGN KEY (`war_id`) REFERENCES `art_group_wars`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_join_requests` ADD CONSTRAINT `art_group_join_requests_art_group_id_fkey` FOREIGN KEY (`art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `art_group_join_requests` ADD CONSTRAINT `art_group_join_requests_artist_id_fkey` FOREIGN KEY (`artist_id`) REFERENCES `artists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `artscape_strokes` ADD CONSTRAINT `artscape_strokes_art_group_id_fkey` FOREIGN KEY (`art_group_id`) REFERENCES `art_groups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chats` ADD CONSTRAINT `chats_artist_id_fkey` FOREIGN KEY (`artist_id`) REFERENCES `artists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chats` ADD CONSTRAINT `chats_commissioner_id_fkey` FOREIGN KEY (`commissioner_id`) REFERENCES `commissioners`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chats` ADD CONSTRAINT `chats_commission_id_fkey` FOREIGN KEY (`commission_id`) REFERENCES `commissions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chat_reads` ADD CONSTRAINT `chat_reads_chat_id_fkey` FOREIGN KEY (`chat_id`) REFERENCES `chats`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chat_reads` ADD CONSTRAINT `chat_reads_participant_id_fkey` FOREIGN KEY (`participant_id`) REFERENCES `registrations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_chat_id_fkey` FOREIGN KEY (`chat_id`) REFERENCES `chats`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_offer_responses` ADD CONSTRAINT `price_offer_responses_message_id_fkey` FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_offer_responses` ADD CONSTRAINT `price_offer_responses_participant_id_fkey` FOREIGN KEY (`participant_id`) REFERENCES `registrations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
