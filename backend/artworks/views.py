from django.db.models import Q
from rest_framework import viewsets, permissions
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .models import Artwork
from .serializers import ArtworkSerializer
from .ai import embed_image, embed_text, cosine, classify_artwork, detect_ai_art

SIMILARITY_THRESHOLD = 0.85


class IsArtistOrAdminOrReadOnly(permissions.BasePermission):
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        if not request.user or not request.user.is_authenticated:
            return False
        role = getattr(request.user, 'role', '')
        return request.user.is_staff or role in ('artist', 'admin')


class ArtworkViewSet(viewsets.ModelViewSet):
    serializer_class = ArtworkSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, IsArtistOrAdminOrReadOnly]

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated:
            if user.is_staff or getattr(user, 'role', '') == 'admin':
                return Artwork.objects.all().order_by('-created_at')
            return Artwork.objects.filter(Q(is_flagged=False) | Q(artist=user)).order_by('-created_at')
        return Artwork.objects.filter(is_flagged=False).order_by('-created_at')

    def perform_create(self, serializer):
        image = self.request.FILES.get('image')

        # 1. Generate CLIP embedding & check similarity against existing artworks
        emb = embed_image(image)
        best_score = 0.0
        best_match = None
        for existing in Artwork.objects.exclude(embedding__isnull=True):
            score = cosine(emb, existing.embedding)
            if score > best_score:
                best_score = score
                best_match = existing

        is_copy = best_score >= SIMILARITY_THRESHOLD

        # 2. Check AI-Generated vs Human Art
        ai_res = detect_ai_art(image)
        is_ai = ai_res["is_ai"]
        ai_conf = ai_res["ai_confidence"]

        # 3. Auto-predict category if user left it blank or default
        category = self.request.data.get('category', '').strip()
        if not category or category == 'General':
            try:
                cls_res = classify_artwork(image)
                category = cls_res["category"]
            except Exception:
                category = category or 'General'

        serializer.save(
            artist=self.request.user,
            category=category,
            embedding=emb,
            similarity_score=round(best_score, 4) if best_match else None,
            similar_to=best_match if is_copy else None,
            is_flagged=is_copy or is_ai,
            is_ai_generated=is_ai,
            ai_confidence=ai_conf,
        )

    @action(detail=False, methods=['get'], permission_classes=[AllowAny])
    def search(self, request):
        q = request.query_params.get('q', '').strip()
        if not q:
            return Response([])

        q_emb = embed_text(q)
        scored = []
        for art in self.get_queryset().exclude(embedding__isnull=True):
            score = cosine(q_emb, art.embedding)
            if score >= 0.20:
                scored.append((score, art))

        scored.sort(key=lambda x: x[0], reverse=True)
        results = []
        for score, art in scored[:24]:
            data = self.get_serializer(art, context={'request': request}).data
            data['match_score'] = round(score, 2)
            results.append(data)
        return Response(results)


@api_view(['POST'])
@permission_classes([AllowAny])
def check_art_standalone(request):
    image = request.FILES.get('image')
    if not image:
        return Response({'error': 'Please upload an image.'}, status=400)

    # 1. AI vs Human Check
    ai_res = detect_ai_art(image)

    # 2. EfficientNet Category Check
    try:
        cls_res = classify_artwork(image)
    except Exception:
        cls_res = {"category": "Unknown", "confidence": 0}

    # 3. CLIP Similarity Check
    emb = embed_image(image)
    best_score = 0.0
    best_title = None
    for art in Artwork.objects.exclude(embedding__isnull=True):
        score = cosine(emb, art.embedding)
        if score > best_score:
            best_score = score
            best_title = art.title

    return Response({
        "is_ai": ai_res["is_ai"],
        "ai_confidence": ai_res["ai_confidence"],
        "authenticity_label": ai_res["label"],
        "predicted_category": cls_res["category"],
        "category_confidence": cls_res["confidence"],
        "max_similarity": round(best_score, 2),
        "similar_to": best_title if best_score >= SIMILARITY_THRESHOLD else None,
    })