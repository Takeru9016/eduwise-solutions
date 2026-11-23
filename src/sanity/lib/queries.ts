export const POSTS_QUERY = `
  *[_type == "post" && defined(slug.current)]|order(publishedAt desc){
    _id,
    title,
    slug,
    publishedAt,
    mainImage,
    "excerpt": pt::text(body[0...1]),
    "categories": categories[]-> { _id, title, slug },
    "author": author-> { _id, name, image }
  }
`;

export const POST_BY_SLUG_QUERY = `
  *[_type == "post" && slug.current == $slug][0]{
    _id,
    _updatedAt,
    title,
    slug,
    publishedAt,
    mainImage,
    socialImage,
    body,
    seoTitle,
    h1,
    seoDescription,
    seoKeywords,
    canonicalUrl,
    noIndex,
    faq,
    "categories": categories[]-> { _id, title, slug },
    "author": author-> { _id, name, image }
  }
`;

export const BLOG_CTA_COURSE_QUERY = `
  *[
    _type == "course" &&
    count(relatedBlogCategories[_ref in $categoryIds]) > 0
  ] | order(count(relatedBlogCategories) asc, featured desc, title asc)[0]{
    title,
    "slug": slug.current
  }
`;

export const RELATED_POSTS_QUERY = `
  *[
    _type == "post" &&
    defined(slug.current) &&
    slug.current != $slug &&
    count((categories[]->_id)[@ in $categoryIds]) > 0
  ] | order(publishedAt desc)[0...3]{
    _id,
    title,
    slug,
    publishedAt,
    mainImage,
    "excerpt": pt::text(body[0...1]),
    "categories": categories[]-> { _id, title, slug },
    "author": author-> { _id, name, image }
  }
`;

export const COURSE_RELATED_POSTS_QUERY = `
  *[
    _type == "post" &&
    defined(slug.current) &&
    count(categories[_ref in *[_type == "course" && slug.current == $slug][0].relatedBlogCategories[]._ref]) > 0
  ] | order(publishedAt desc)[0...3]{
    _id,
    title,
    slug,
    publishedAt,
    mainImage,
    "excerpt": pt::text(body[0...1]),
    "categories": categories[]-> { _id, title, slug },
    "author": author-> { _id, name, image }
  }
`;

export const CATEGORIES_QUERY = `
  *[_type == "category"]|order(title asc){
    _id,
    title,
    slug
  }
`;

export const GOOGLE_REVIEWS_QUERY = `
  *[_type == "googleReview"] | order(publishedAt desc) {
    _id,
    reviewerName,
    reviewerImage,
    reviewText,
    rating,
    isVerified,
    "category": category->slug.current,
    publishedAt
  }
`;

export const GOOGLE_REVIEWS_BY_CATEGORY_QUERY = `
  *[_type == "googleReview" && category->slug.current == $categorySlug] | order(publishedAt desc) {
    _id,
    reviewerName,
    reviewerImage,
    reviewText,
    rating,
    isVerified,
    "category": category->slug.current,
    publishedAt
  }
`;

export const TESTIMONIALS_QUERY = `
  *[_type == "testimonial"] | order(order asc) {
    _id,
    name,
    role,
    company,
    content,
    avatar,
    "avatarPath": coalesce(avatarPath, avatar),
    rating,
    linkedinUrl,
    order
  }
`;

export const FAQ_CATEGORIES_QUERY = `
  *[_type == "faqCategory"] | order(order asc) {
    _id,
    title,
    icon,
    order,
    questions[] {
      _key,
      question,
      answer
    }
  }
`;

export const DEVOPS_FAQ_QUERY = `
  *[_type == "devopsFAQ"][0] {
    _id,
    title,
    questions[] {
      _key,
      question,
      answer
    }
  }
`;

export const PRESS_FEATURES_QUERY = `
  *[_type == "pressFeature"] | order(order asc) {
    _id,
    publicationName,
    "publicationLogoUrl": publicationLogo.asset->url,
    headline,
    description,
    articleUrl,
    publishedAt,
    order,
    featured
  }
`;

// Lightweight course list for Navbar mega-menu and Footer links
export const COURSES_NAV_QUERY = `
  *[_type == "course"] | order(category asc, title asc) {
    _id,
    title,
    "slug": slug.current,
    category,
    emoji
  }
`;

// Course Queries
const COURSE_BROCHURE_URL = "coalesce(brochureFile.asset->url, brochureUrl)";

export const COURSE_BROCHURE_BY_SLUG_QUERY = `
  *[_type == "course" && slug.current == $slug][0] {
    title,
    "brochureUrl": ${COURSE_BROCHURE_URL}
  }
`;

export const COURSE_BY_SLUG_QUERY = `
  *[_type == "course" && slug.current == $slug][0] {
    _id,
    title,
    slug,
    subtitle,
    description,
    category,
    "heroImageUrl": coalesce(heroImage.asset->url, heroImagePath),
    accentColor,
    emoji,
    duration,
    featured,
    stats,
    features,
    highlights,
    overview,
    modules,
    capstone,
    "brochureUrl": ${COURSE_BROCHURE_URL},
    enrolmentMode,
    counsellingLabel,
    counsellingWhatsAppUrl,
    mentors {
      enabled,
      sectionTitle,
      sectionDescription,
      profiles[] {
        _key,
        name,
        role,
        experience,
        bio,
        expertise,
        linkedInUrl,
        profileLinkLabel,
        "imageUrl": coalesce(image.asset->url, imagePath)
      }
    },
    mentor {
      enabled,
      sectionEyebrow,
      sectionTitle,
      sectionDescription,
      name,
      role,
      experience,
      bio,
      expertise,
      linkedInUrl,
      profileLinkLabel,
      "imageUrl": coalesce(image.asset->url, imagePath)
    },
    certificate {
      enabled,
      sectionEyebrow,
      sectionTitle,
      sectionDescription,
      description,
      issuer,
      issuerPrefix,
      completionRequirements,
      completionRequirementsTitle,
      "imageUrl": image.asset->url
    },
    price,
    originalPrice,
    emiOption,
    whatsIncluded,
    careerPaths,
    targetAudience,
    isJobGuaranteeProgram,
    tools[] {
      name,
      description,
      "logoUrl": logo.asset->url
    },
    prtSteps,
    isaSteps,
    careerTrack,
    hiringPartners[] {
      name,
      "logoUrl": logo.asset->url
    },
    careerServiceFee,
    faq,
    batchInfo,
    industryGrowth,
    seoTitle,
    seoDescription,
    seoKeywords
  }
`;

export const ALL_COURSE_SLUGS_QUERY = `
  *[_type == "course" && defined(slug.current)] {
    "slug": slug.current,
    "updatedAt": _updatedAt,
    "hasBrochure": coalesce(${COURSE_BROCHURE_URL}, "") != "",
    "contentDates": array::compact([
      heroImage.asset->_updatedAt,
      mentor.image.asset->_updatedAt,
      certificate.image.asset->_updatedAt,
      brochureFile.asset->_updatedAt
    ]) + array::compact(coalesce(mentors.profiles[].image.asset->_updatedAt, [])) + *[
      _type in ["placedStudent", "googleReview"] &&
      category->slug.current == ^.slug.current
    ]._updatedAt + (
      *[_type == "post" && defined(slug.current) && references(^.relatedBlogCategories[]._ref)]
        | order(publishedAt desc)[0...3]
    )._updatedAt
  }
`;

export const SITEMAP_POSTS_QUERY = `
  *[_type == "post" && defined(slug.current) && noIndex != true] {
    "slug": slug.current,
    "updatedAt": _updatedAt,
    "contentDates": array::compact([author->_updatedAt, mainImage.asset->_updatedAt]) + coalesce(categories[]->_updatedAt, [])
  }
`;

export const SITEMAP_RESOURCES_QUERY = `
  *[_type == "leadMagnet" && isActive == true && defined(slug.current)] {
    "slug": slug.current,
    "updatedAt": _updatedAt,
    "contentDates": array::compact([coverImage.asset->_updatedAt, pdfFile.asset->_updatedAt])
  }
`;

export const SITEMAP_PAGE_UPDATES_QUERY = `
  *[_type in $types && !(_id in path("drafts.**")) && !(_id in path("versions.**"))] {
    _type,
    "updatedAt": _updatedAt
  }
`;

export const COURSES_LIST_QUERY = `
  *[_type == "course"] | order(category asc, title asc) {
    _id,
    title,
    slug,
    subtitle,
    category,
    "heroImageUrl": coalesce(heroImage.asset->url, heroImagePath),
    emoji,
    duration,
    price,
    originalPrice,
    featured
  }
`;

export const FEATURED_PROGRAMS_QUERY = `
  *[_type == "course" && featured == true] | order(title asc) {
    _id,
    title,
    slug,
    subtitle,
    description,
    category,
    "heroImageUrl": coalesce(heroImage.asset->url, heroImagePath),
    duration,
    stats
  }
`;

export const LEAD_MAGNETS_QUERY = `
  *[_type == "leadMagnet" && isActive == true] | order(_createdAt desc) {
    _id,
    title,
    slug,
    description,
    category,
    "coverImageUrl": coverImage.asset->url
  }
`;

export const LEAD_MAGNET_BY_SLUG_QUERY = `
  *[_type == "leadMagnet" && slug.current == $slug && isActive == true][0] {
    _id,
    title,
    slug,
    description,
    category,
    "coverImageUrl": coverImage.asset->url,
    "pdfUrl": pdfFile.asset->url,
    "pdfFilename": pdfFile.asset->originalFilename
  }
`;

// Chatbot knowledge base: everything needed to answer prospective-student
// questions, sourced live from Sanity instead of a hand-maintained text file.
export const CHATBOT_KNOWLEDGE_QUERY = `
{
  "courses": *[_type == "course"] | order(category asc, title asc) {
    title,
    subtitle,
    description,
    category,
    duration,
    enrolmentMode,
    price,
    originalPrice,
    emiOption,
    whatsIncluded,
    isJobGuaranteeProgram,
    faq
  },
  "faqCategories": *[_type == "faqCategory"] | order(order asc) {
    title,
    questions[] { question, answer }
  },
  "devopsFaq": *[_type == "devopsFAQ"][0] {
    title,
    questions[] { question, answer }
  }
}
`;

export const PRICING_QUERY = `
  *[_type == "course" && (enrolmentMode == "counselling" || price > 0)] | order(category asc, title asc) {
    _id,
    title,
    slug,
    subtitle,
    category,
    duration,
    enrolmentMode,
    counsellingLabel,
    "price": select(enrolmentMode == "counselling" => null, price),
    "originalPrice": select(enrolmentMode == "counselling" => null, originalPrice),
    "emiOption": select(enrolmentMode == "counselling" => null, emiOption),
    whatsIncluded,
    featured,
    isJobGuaranteeProgram
  }
`;

export const REDIRECTS_QUERY = `
  *[_type == "redirect" && isActive == true] {
    source,
    destination,
    permanent
  }
`;

export const HOME_PAGE_QUERY = `*[_id == "homePage"][0]`;

export const COURSE_CATEGORIES_QUERY = `*[_type == "course"].category`;

export const AWS_PAGE_QUERY = `*[_id == "awsPage"][0]`;

export const AWS_CERTIFICATIONS_QUERY = `
  *[_type == "awsCertification"] | order(order asc) {
    _id,
    title,
    code,
    level,
    order,
    description,
    examFee,
    studyWeeks,
    badgeImagePath,
    "badgeImageUrl": badgeImage.asset->url,
    domains,
    studyTips,
    resources,
    sampleQA
  }
`;
