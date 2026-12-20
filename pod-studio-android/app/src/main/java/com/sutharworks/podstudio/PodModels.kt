package com.sutharworks.podstudio

import android.net.Uri

enum class PodPlatform(
    val key: String,
    val label: String,
    val uploadUrl: String,
    val bulkUrl: String? = null,
    val hostRegex: Regex,
    val uploaderRegex: Regex,
    val postSaveRegex: Regex,
    val supportsTranslations: Boolean = false
) {
    REDBUBBLE(
        key = "redbubble",
        label = "Redbubble",
        uploadUrl = "https://www.redbubble.com/portfolio/images/new",
        hostRegex = Regex("""^https://(www\.)?redbubble\.com/""", RegexOption.IGNORE_CASE),
        uploaderRegex = Regex("""(/portfolio/images/new\b|/duplicate\b)""", RegexOption.IGNORE_CASE),
        postSaveRegex = Regex("""(/shop/ap/\d+|/portfolio/images/\d+/edit|/portfolio/manage_works|/portfolio/works|/studio/|/i/|/people/[^/]+/works)""", RegexOption.IGNORE_CASE),
        supportsTranslations = true
    ),
    TEEPUBLIC(
        key = "teepublic",
        label = "TeePublic",
        uploadUrl = "https://www.teepublic.com/design/quick_create",
        bulkUrl = "https://www.teepublic.com/designs/bulk_uploader",
        hostRegex = Regex("""^https://(www\.)?teepublic\.com/""", RegexOption.IGNORE_CASE),
        uploaderRegex = Regex("""(/designs/\d+/edit\b|/designs?/new\b|/designs/bulk_uploader\b)""", RegexOption.IGNORE_CASE),
        postSaveRegex = Regex("""(/t-shirt/|/designs/\d+\b(?!/edit)|/stores/|/user/|/account/)""", RegexOption.IGNORE_CASE)
    ),
    ZAZZLE(
        key = "zazzle",
        label = "Zazzle",
        uploadUrl = "https://www.zazzle.com/create",
        hostRegex = Regex("""^https://(www\.)?zazzle\.com/""", RegexOption.IGNORE_CASE),
        uploaderRegex = Regex("""(/create\b|/my/design)""", RegexOption.IGNORE_CASE),
        postSaveRegex = Regex("""(/pd/|/collections/|/store/)""", RegexOption.IGNORE_CASE)
    ),
    SOCIETY6(
        key = "society6",
        label = "Society6",
        uploadUrl = "https://society6.com/studio",
        hostRegex = Regex("""^https://(www\.)?society6\.com/""", RegexOption.IGNORE_CASE),
        uploaderRegex = Regex("""(/studio\b|/upload\b)""", RegexOption.IGNORE_CASE),
        postSaveRegex = Regex("""(/product/|/a/artists/|/studio/artworks)""", RegexOption.IGNORE_CASE)
    ),
    THREADLESS(
        key = "threadless",
        label = "Threadless",
        uploadUrl = "https://www.threadless.com/artist-shops/dashboard",
        hostRegex = Regex("""^https://(www\.)?threadless\.com/""", RegexOption.IGNORE_CASE),
        uploaderRegex = Regex("""(/artist-shops/.*(new|upload|product)|/designs/new)""", RegexOption.IGNORE_CASE),
        postSaveRegex = Regex("""(/shop/|/artist-shops/dashboard)""", RegexOption.IGNORE_CASE)
    );

    companion object {
        fun fromUrl(url: String?): PodPlatform? =
            if (url.isNullOrBlank()) null else values().firstOrNull { it.hostRegex.containsMatchIn(url) }
    }
}

data class ListingTranslation(
    val language: String,
    val title: String,
    val description: String,
    val tags: List<String>
)

data class ListingItem(
    val number: Int,
    val id: String,
    val date: String,
    val topic: String,
    val title: String,
    val description: String,
    val tags: List<String>,
    val imageName: String,
    var imageUri: Uri? = null,
    val translations: List<ListingTranslation> = emptyList()
)
