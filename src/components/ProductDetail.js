
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CaretRight,
  CaretLeft,
  CaretUp,
  CaretDown,
  Minus,
  Play,
  Plus,
  ShoppingCart,
  Lightning,
  ShieldCheck,
  Check,
  Cube,
  Stack,
  ArrowRight,
  MagnifyingGlassPlus,
  MagnifyingGlassMinus,
  Truck,
  XIcon,
} from "@phosphor-icons/react";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/gsap";
import ProductImage from "@/components/ProductImage";
import SilkSwatch from "@/components/SilkSwatch";
import { trackProductView } from "@/api/view.api";
import { uploadPersonalisationLogo } from "@/api/personalisation.api";
import { useCartStore, useInCart } from "@/store/cartStore";
import { formatINR, colorHex, unitPriceFor } from "@/lib/format";

const BULK_THRESHOLD = 25;

// Supports both raw colour IDs and populated colour objects.
const getComboColorId = (value) =>
  String(value?._id ?? value?.id ?? value ?? "");

export default function ProductDetail({ product: p }) {
  const router = useRouter();
  const add = useCartStore((s) => s.add);
  const openDrawer = useCartStore((s) => s.openDrawer);

  const [selected, setSelected] = useState({});

  const [selectedBaseType, setSelectedBaseType] = useState("");
  const [selectedFamilyKey, setSelectedFamilyKey] = useState("");
  const [selectedColorId, setSelectedColorId] = useState("");

  const [colorMode, setColorMode] = useState("SINGLE");
  const [selectedSecondaryColorId, setSelectedSecondaryColorId] =
    useState("");

  const filamentsList = p.filaments || [];
  const hasFilaments = filamentsList.length > 0;

  const BASE_ORDER = ["PLA", "PETG", "ABS", "ASA"];

  const baseTypes = useMemo(() => {
    const unique = [
      ...new Set(filamentsList.map((f) => f.type).filter(Boolean)),
    ];

    return unique.sort((a, b) => {
      const ai = BASE_ORDER.indexOf(a);
      const bi = BASE_ORDER.indexOf(b);

      if (ai === -1 && bi === -1) return a.localeCompare(b);
      if (ai === -1) return 1;
      if (bi === -1) return -1;

      return ai - bi;
    });
  }, [filamentsList]);

  useEffect(() => {
    if (baseTypes.length > 0 && !selectedBaseType) {
      setSelectedBaseType(
        baseTypes.includes("PLA") ? "PLA" : baseTypes[0]
      );
    }
  }, [baseTypes]);

  const filamentsInBase = useMemo(
    () => filamentsList.filter((f) => f.type === selectedBaseType),
    [filamentsList, selectedBaseType]
  );

  const familiesInBase = useMemo(() => {
    const map = new Map();

    filamentsInBase.forEach((f) => {
      const key = f.colorFamily?.id || "__none__";
      const name = f.colorFamily?.name || "Unclassified";

      if (!map.has(key)) map.set(key, { key, name });
    });

    const PRIORITY = ["pure", "radiant", "special"];

    const rank = (name) => {
      if (name === "Unclassified") return Number.POSITIVE_INFINITY;

      const i = PRIORITY.indexOf(name.trim().toLowerCase());

      return i === -1 ? PRIORITY.length : i;
    };

    return [...map.values()]
      .map((f, i) => ({ f, i }))
      .sort((a, b) => rank(a.f.name) - rank(b.f.name) || a.i - b.i)
      .map(({ f }) => f);
  }, [filamentsInBase]);

  const colorsInFamily = useMemo(() => {
    if (!selectedBaseType || !selectedFamilyKey) return [];

    const list = [];

    filamentsInBase
      .filter(
        (f) => (f.colorFamily?.id || "__none__") === selectedFamilyKey
      )
      .forEach((f) => {
        f.colors.forEach((c) => {
          list.push({
            ...c,
            filamentId: f.id,
            filamentName: f.name,
            finish: f.finish,
            priceDelta: f.priceDelta,
            priceMultiplier: f.priceMultiplier,
          });
        });
      });

    return list;
  }, [filamentsInBase, selectedBaseType, selectedFamilyKey]);

  const selectedColor = useMemo(
    () => colorsInFamily.find((c) => c.id === selectedColorId) || null,
    [colorsInFamily, selectedColorId]
  );

  const dualMode = p.allowDualColor && colorMode === "DUAL";

  const selectedSecondaryColor = useMemo(
    () =>
      dualMode
        ? colorsInFamily.find((c) => c.id === selectedSecondaryColorId) || null
        : null,
    [dualMode, colorsInFamily, selectedSecondaryColorId]
  );

  // Admin-defined whitelist:
  // {
  //   primaryPartName,
  //   primary,
  //   secondaryPartName,
  //   secondary
  // }
  const combosList = p.allowedColorCombos || [];

  useEffect(() => {
  console.log("FULL PRODUCT:", p);

  console.log(
    "ALLOWED COLOR COMBOS:",
    JSON.stringify(p.allowedColorCombos, null, 2)
  );

  console.table(p.allowedColorCombos || []);
}, [p]);

  const hasCombos = combosList.length > 0;

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    console.log("ProductDetail allowedColorCombos:", p.allowedColorCombos);
  }, [p.allowedColorCombos]);


  // A combo with no `primary` means "any colour is allowed for the Primary
  // part" (same for secondary). When any such entry is present, the
  // corresponding picker shows every colour in the filament.
  const allowedPrimaryIds = useMemo(() => {
    if (!hasCombos) return null;
    const anyPrimary = combosList.some((pair) => !pair.primary);
    if (anyPrimary) return null;
    return new Set(
      combosList.map((pair) => getComboColorId(pair.primary))
    );
  }, [combosList, hasCombos]);

  // A combo matches the current primary if it has no colour pinned (any),
  // or if its primary equals the selected colour.
  const matchingPrimaryCombos = useMemo(() => {
    if (!dualMode) return [];
    if (!selectedColorId) return combosList;
    return combosList.filter(
      (combo) =>
        !combo.primary ||
        getComboColorId(combo.primary) === String(selectedColorId)
    );
  }, [combosList, dualMode, selectedColorId]);

  const allowedSecondaryIds = useMemo(() => {
    if (!hasCombos || !selectedColorId) return null;
    const anySecondary = matchingPrimaryCombos.some((pair) => !pair.secondary);
    if (anySecondary) return null;
    const set = new Set();
    matchingPrimaryCombos.forEach((pair) => {
      if (pair.secondary) set.add(getComboColorId(pair.secondary));
    });
    return set;
  }, [hasCombos, selectedColorId, matchingPrimaryCombos]);

  const selectedColorCombo = useMemo(() => {
    if (!dualMode || !selectedColorId || !selectedSecondaryColorId) return null;
    // Prefer an exact match over an "any" match so part names reflect the
    // most specific entry when the admin has mixed restricted + unrestricted
    // combos.
    const exact = matchingPrimaryCombos.find(
      (combo) =>
        combo.secondary &&
        getComboColorId(combo.secondary) === String(selectedSecondaryColorId)
    );
    if (exact) return exact;
    return matchingPrimaryCombos.find((combo) => !combo.secondary) || null;
  }, [dualMode, selectedColorId, selectedSecondaryColorId, matchingPrimaryCombos]);

  // Before a colour is chosen, show a part name only if all candidate
  // combinations agree. Once both colours are chosen, use the exact pair.
  const getSharedPartName = (key) => {
    if (!matchingPrimaryCombos.length) return "";
    const name = matchingPrimaryCombos[0]?.[key]?.trim() || "";
    return matchingPrimaryCombos.every((combo) => (combo[key]?.trim() || "") === name)
      ? name : "";
  };

  const primaryPartName = dualMode
    ? (selectedColorCombo ? selectedColorCombo.primaryPartName || "" : getSharedPartName("primaryPartName"))
    : "";
  const secondaryPartName = dualMode
    ? (selectedColorCombo ? selectedColorCombo.secondaryPartName || "" : getSharedPartName("secondaryPartName"))
    : "";

  // Both pickers always scope to the selected colour family. When the admin
  // pinned specific colours we also filter by those; when they left colours
  // blank the picker just offers every colour in the family (same as SINGLE
  // mode).
  const primaryColorChoices = useMemo(() => {
    if (dualMode && allowedPrimaryIds) {
      return colorsInFamily.filter((c) =>
        allowedPrimaryIds.has(String(c.id))
      );
    }
    return colorsInFamily;
  }, [colorsInFamily, allowedPrimaryIds, dualMode]);

  const secondaryColorChoices = useMemo(() => {
    if (allowedSecondaryIds) {
      return colorsInFamily.filter((c) =>
        allowedSecondaryIds.has(String(c.id))
      );
    }
    return colorsInFamily;
  }, [colorsInFamily, allowedSecondaryIds]);

  const selectedFilament = useMemo(() => {
    if (!selectedColor) return null;

    return (
      filamentsList.find((f) => f.id === selectedColor.filamentId) || null
    );
  }, [filamentsList, selectedColor]);

  const selectedFamily = useMemo(
    () => familiesInBase.find((f) => f.key === selectedFamilyKey) || null,
    [familiesInBase, selectedFamilyKey]
  );

  const [qty, setQty] = useState(p.minQty || 1);
  const [activeSlide, setActiveSlide] = useState(0);
  const [added, setAdded] = useState(false);
  const [optError, setOptError] = useState("");
  const art = useRef(null);

  const [customText, setCustomText] = useState("");
  const [logoFile, setLogoFile] = useState(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  const THUMB_WINDOW = 5;
  const [thumbStart, setThumbStart] = useState(0);

  const ZOOM_LEVELS = [1, 1.75, 2.5, 3.5];
  const [zoomPos, setZoomPos] = useState({ x: 50, y: 50 });
  const [zoomHover, setZoomHover] = useState(false);
  const [zoomPinned, setZoomPinned] = useState(false);
  const [zoomStep, setZoomStep] = useState(2);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxSlide, setLightboxSlide] = useState(0);

  const slides = useMemo(() => {
    const imgs = (p.images?.length ? p.images : [p.image]).map((url) => ({
      kind: "image",
      url,
    }));

    const vids = (p.videos || []).map((v) => ({
      kind: "video",
      url: v.url,
      poster: v.poster || "",
      alt: v.alt || "",
    }));

    return [...imgs, ...vids];
  }, [p.images, p.image, p.videos]);

  const active = slides[activeSlide] || slides[0];

  const canZoom = active?.kind !== "video";
  const zoomOn = canZoom && (zoomHover || zoomPinned);
  const zoomScale = ZOOM_LEVELS[zoomStep];

  const updateZoomPos = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();

    const x = Math.max(
      0,
      Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)
    );

    const y = Math.max(
      0,
      Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)
    );

    setZoomPos({ x, y });
  };

  useEffect(() => {
    setZoomHover(false);
    setZoomPinned(false);
  }, [activeSlide]);

  useEffect(() => {
    if (!lightboxOpen) return;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") setLightboxOpen(false);
      if (e.key === "ArrowRight") setLightboxSlide((i) => Math.min(slides.length - 1, i + 1));
      if (e.key === "ArrowLeft") setLightboxSlide((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [lightboxOpen, slides.length]);

  useEffect(() => {
    setThumbStart((start) => {
      if (activeSlide < start) return activeSlide;

      if (activeSlide >= start + THUMB_WINDOW) {
        return Math.max(0, activeSlide - THUMB_WINDOW + 1);
      }

      return start;
    });
  }, [activeSlide]);

  useEffect(() => {
    if (!dualMode || !allowedSecondaryIds || !selectedSecondaryColorId) {
      return;
    }

    if (!allowedSecondaryIds.has(String(selectedSecondaryColorId))) {
      setSelectedSecondaryColorId("");
    }
  }, [dualMode, allowedSecondaryIds, selectedSecondaryColorId]);

  useEffect(() => {
    if (!dualMode || !selectedColorId || selectedSecondaryColorId) return;

    if (secondaryColorChoices.length === 1 &&
        secondaryColorChoices[0].stock > 0 &&
        secondaryColorChoices[0].id !== selectedColorId) {
      setSelectedSecondaryColorId(secondaryColorChoices[0].id);
    }
  }, [
    dualMode,
    selectedColorId,
    selectedSecondaryColorId,
    secondaryColorChoices,
  ]);

  useEffect(() => {
    const productId = p.id || p._id;

    if (!productId) return;

    const startedAt = Date.now();
    let reported = false;

    const report = () => {
      if (reported) return;

      reported = true;

      trackProductView({
        productId,
        duration: (Date.now() - startedAt) / 1000,
      });
    };

    window.addEventListener("pagehide", report);

    return () => {
      window.removeEventListener("pagehide", report);
      report();
    };
  }, [p.id, p._id]);

  // Colour surcharge multiplier based on selected size.
  // Size names map to fixed ranks: small=1, medium=2, large=3.
  // For products with no Size option, falls back to product.defaultColorSurchargeRank.
  const SIZE_RANK = { small: 1, medium: 2, large: 3 };

  const sizeScale = useMemo(() => {
    const sizeOpt = (p.options || []).find(
      (o) => o.name?.toLowerCase() === "size"
    );
    if (!sizeOpt) {
      return p.defaultColorSurchargeRank ?? 1;
    }
    const selectedVal = selected[sizeOpt.name] || "";
    return SIZE_RANK[selectedVal.toLowerCase()] ?? 1;
  }, [p.options, p.defaultColorSurchargeRank, selected]);

  const chosenValues = useMemo(() => {
    const fromOptions = (p.options || [])
      .map((o) => (o.values || []).find((v) => v.value === selected[o.name]))
      .filter(Boolean);

    if (selectedFilament) {
      // Pure colour family keeps its surcharge constant across sizes.
      // Every other family (Radiant, Special, …) scales 1× / 2× / 3× with size.
      const familyName = selectedFamily?.name?.toLowerCase() || "";
      const colorScale = familyName === "pure" ? 1 : sizeScale;

      fromOptions.push({
        priceDelta: (selectedFilament.priceDelta || 0) * colorScale,
        priceMultiplier: selectedFilament.priceMultiplier,
      });
    }

    if (dualMode && selectedSecondaryColor) {
      const familyName = selectedFamily?.name?.toLowerCase() || "";
      const colorScale = familyName === "pure" ? 1 : sizeScale;
      fromOptions.push({
        priceDelta: (selectedSecondaryColor.priceDelta || 0) * colorScale,
        priceMultiplier: selectedSecondaryColor.priceMultiplier || 1,
      });
    }

    if (dualMode && p.dualColorSurcharge > 0) {
      fromOptions.push({
        priceDelta: p.dualColorSurcharge,
        priceMultiplier: 1,
      });
    }

    return fromOptions;
  }, [p.options, p.dualColorSurcharge, selected, selectedFilament, dualMode, selectedFamily, sizeScale, selectedSecondaryColor]);

  const unit = useMemo(
    () => unitPriceFor(p, qty, chosenValues),
    [p, qty, chosenValues]
  );

  const optionedBase = useMemo(
    () => unitPriceFor(p, p.minQty || 1, chosenValues),
    [p, chosenValues]
  );

  const tiered = unit < optionedBase;
  const lineTotal = unit * qty;

  const off =
    p.compareAt && p.compareAt > unit
      ? Math.round(((p.compareAt - unit) / p.compareAt) * 100)
      : 0;

  const tiers = useMemo(
    () => [
      { minQty: p.minQty || 1, discountPercent: 0, price: p.price },
      ...(p.bulkTiers || []).map((t) => ({
        ...t,
        price: Math.round(
          (Number(p.price) || 0) *
            (1 - (Number(t.discountPercent) || 0) / 100)
        ),
      })),
    ],
    [p]
  );

  const tierIndex = tiers.reduce(
    (best, t, i) => (qty >= t.minQty ? i : best),
    0
  );

  const nextTier = tiers[tierIndex + 1];

  const bulkOptsParam = [
    Object.keys(selected).length
      ? `&options=${encodeURIComponent(JSON.stringify(selected))}`
      : "",
    hasFilaments && selectedBaseType
      ? `&baseType=${encodeURIComponent(selectedBaseType)}`
      : "",
    hasFilaments && selectedFamilyKey
      ? `&familyKey=${encodeURIComponent(selectedFamilyKey)}`
      : "",
    hasFilaments && selectedColorId
      ? `&colorId=${encodeURIComponent(selectedColorId)}`
      : "",
  ].join("");

  const optionsRef = useRef(null);
  const sectionRefs = useRef({});

  const registerSection = (key) => (el) => {
    if (el) sectionRefs.current[key] = el;
    else delete sectionRefs.current[key];
  };

  const selectedOptions = () => {
    const list = (p.options || []).map((o) => {
      const v = (o.values || []).find((x) => x.value === selected[o.name]);

      return {
        name: o.name,
        value: selected[o.name],
        priceDelta: Number(v?.priceDelta) || 0,
        priceMultiplier:
          v?.priceMultiplier != null ? Number(v.priceMultiplier) : 1,
      };
    });

    if (selectedFilament) {
      const familyName = selectedFamily?.name?.toLowerCase() || "";
      const colorScale = familyName === "pure" ? 1 : sizeScale;
      list.push({
        name: "Filament",
        value: selectedFilament.name,
        priceDelta: (selectedFilament.priceDelta || 0) * colorScale,
        priceMultiplier: selectedFilament.priceMultiplier,
      });
    }

    if (selectedColor) {
      list.push({
        name: dualMode ? "Primary Color" : "Color",
        value: selectedColor.name,
        priceDelta: 0,
        priceMultiplier: 1,
      });
    }

    if (dualMode && selectedSecondaryColor) {
      const familyName = selectedFamily?.name?.toLowerCase() || "";
      const colorScale = familyName === "pure" ? 1 : sizeScale;
      list.push({
        name: "Secondary Color",
        value: selectedSecondaryColor.name,
        priceDelta: (selectedSecondaryColor.priceDelta || 0) * colorScale,
        priceMultiplier: selectedSecondaryColor.priceMultiplier || 1,
      });
      if (p.dualColorSurcharge > 0) {
        list.push({
          name: "Dual Color Surcharge",
          value: "",
          priceDelta: p.dualColorSurcharge,
          priceMultiplier: 1,
        });
      }
    }

    return list;
  };

  const missingOption = () => {
    const miss = (p.options || []).find((o) => !selected[o.name]);

    if (miss) return miss;
    if (hasFilaments && !selectedBaseType) return { name: "filament" };
    if (hasFilaments && !selectedFamilyKey) return { name: "color family" };

    if (hasFilaments && !selectedColorId) {
      return { name: dualMode ? "primary color" : "color" };
    }

    if (dualMode && !selectedSecondaryColorId) {
      return { name: "secondary color" };
    }

    if (dualMode && selectedSecondaryColorId === selectedColorId) {
      return { name: "a secondary color different from the primary" };
    }

    return null;
  };

  const missingOptionList = () => {
    const list = (p.options || [])
      .filter((o) => !selected[o.name])
      .map((o) => o.name);

    if (hasFilaments && !selectedBaseType) list.push("filament");
    if (hasFilaments && !selectedFamilyKey) list.push("color family");

    if (hasFilaments && !selectedColorId) {
      list.push(dualMode ? "primary color" : "color");
    }

    if (dualMode && !selectedSecondaryColorId) {
      list.push("secondary color");
    }

    if (dualMode && selectedSecondaryColorId === selectedColorId) {
      list.push("a secondary color different from the primary");
    }

    return list;
  };

  const joinNaturally = (list) => {
    if (list.length <= 1) return list[0] || "";
    if (list.length === 2) return `${list[0]} and ${list[1]}`;

    return `${list.slice(0, -1).join(", ")}, and ${list[list.length - 1]}`;
  };

  const inCart = useInCart(
    p.id || p._id,
    missingOption() ? null : selectedOptions()
  );

  const doAdd = async (thenCheckout = false) => {
    const list = missingOptionList();

    if (list.length > 0) {
      setOptError(
        `Kindly select ${joinNaturally(list)} to continue adding to cart`
      );

      const first = missingOption();

      const target =
        (first && sectionRefs.current[first.name]) || optionsRef.current;

      target?.scrollIntoView({ behavior: "smooth", block: "start" });

      return false;
    }

    setOptError("");

    if (inCart) {
      if (!thenCheckout) openDrawer();
      return true;
    }

    let personalisation = {};

    if (p.isCustomisable) {
      const text = customText.trim();

      if (text) personalisation.text = text;

      if (logoFile) {
        try {
          setIsUploadingLogo(true);

          const res = await uploadPersonalisationLogo(logoFile);

          personalisation.logo = {
            url: res?.url,
            publicId: res?.publicId,
            originalName: res?.originalName,
          };
        } catch (err) {
          setOptError(err?.message || "Logo upload failed");
          return false;
        } finally {
          setIsUploadingLogo(false);
        }
      }
    }

    return (
      add(p, {
        options: selectedOptions(),
        qty,
        origin: thenCheckout
          ? null
          : art.current?.getBoundingClientRect(),
        openCart: !thenCheckout,
        personalisation,
      }) === true
    );
  };

  const handleAdd = async () => {
    if ((await doAdd()) && !inCart) {
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
    }
  };

  const handleBuy = async () => {
    if (await doAdd(true)) router.push("/checkout");
  };

  return (
    <div className="bg-shell">
      <nav className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-1.5 px-5 py-3 text-xs text-ink-3 lg:px-8">
        <Link href="/" className="hover:text-flame">
          Home
        </Link>
        <CaretRight size={11} />
        <Link href="/shop" className="hover:text-flame">
          Shop
        </Link>

        {p.categoryName && (
          <>
            <CaretRight size={11} />
            <Link
              href={`/shop?category=${p.category}`}
              className="hover:text-flame"
            >
              {p.categoryName}
            </Link>
          </>
        )}

        <CaretRight size={11} />
        <span className="font-semibold text-ink">{p.name}</span>
      </nav>

      <div className="mx-auto max-w-[1500px] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,660px)] lg:items-start">
        {/* LEFT — gallery */}
        <div className="lg:sticky lg:top-[99px] lg:pl-8">
          <div className="flex flex-col-reverse gap-3 px-5 py-8 lg:flex-row lg:px-0">
            {slides.length > 1 &&
              (() => {
                const canPrev = thumbStart > 0;
                const canNext = thumbStart + THUMB_WINDOW < slides.length;

                const visible = slides.slice(
                  thumbStart,
                  thumbStart + THUMB_WINDOW
                );

                const showNav = slides.length > THUMB_WINDOW;

                return (
                  <div className="flex flex-row items-center gap-2 lg:flex-col">
                    {showNav && (
                      <button
                        type="button"
                        onClick={() =>
                          setThumbStart((s) => Math.max(0, s - 1))
                        }
                        disabled={!canPrev}
                        aria-label="Previous thumbnails"
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line bg-shell text-ink-3 transition-colors hover:border-ink-5 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <CaretLeft
                          size={13}
                          weight="bold"
                          className="lg:hidden"
                        />
                        <CaretUp
                          size={13}
                          weight="bold"
                          className="hidden lg:block"
                        />
                      </button>
                    )}

                    <div className="flex flex-row gap-2 lg:flex-col">
                      {visible.map((s, idx) => {
                        const i = thumbStart + idx;

                        return (
                          <button
                            key={i}
                            onClick={() => setActiveSlide(i)}
                            aria-label={
                              s.kind === "video"
                                ? `Play video ${i + 1}`
                                : `View image ${i + 1}`
                            }
                            className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-canvas transition-colors ${
                              i === activeSlide
                                ? "border-flame"
                                : "border-line hover:border-ink-5"
                            }`}
                          >
                            <ProductImage
                              src={
                                s.kind === "video"
                                  ? s.poster || p.image
                                  : s.url
                              }
                              alt=""
                              sizes="64px"
                              overlay
                            />

                            {s.kind === "video" && (
                              <span className="absolute inset-0 grid place-items-center bg-black/25">
                                <Play
                                  size={16}
                                  weight="fill"
                                  className="text-white drop-shadow"
                                />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {showNav && (
                      <button
                        type="button"
                        onClick={() =>
                          setThumbStart((s) =>
                            Math.min(slides.length - THUMB_WINDOW, s + 1)
                          )
                        }
                        disabled={!canNext}
                        aria-label="Next thumbnails"
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line bg-shell text-ink-3 transition-colors hover:border-ink-5 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <CaretRight
                          size={13}
                          weight="bold"
                          className="lg:hidden"
                        />
                        <CaretDown
                          size={13}
                          weight="bold"
                          className="hidden lg:block"
                        />
                      </button>
                    )}
                  </div>
                );
              })()}

            <div className="relative flex-1 lg:mx-auto lg:max-w-105">
              <div
                ref={art}
                onMouseEnter={() => canZoom && setZoomHover(true)}
                onMouseLeave={() => setZoomHover(false)}
                onMouseMove={canZoom ? updateZoomPos : undefined}
                onClick={() => {
                  if (active?.kind === "video") return;
                  setLightboxSlide(activeSlide);
                  setLightboxOpen(true);
                }}
                className={`relative aspect-square w-full overflow-hidden rounded-3xl bg-canvas ${
                  active?.kind !== "video" ? "cursor-zoom-in" : ""
                }`}
              >
                {slides.some((s) => s.kind !== "video") ? (
                  slides.map((s, i) =>
                    s.kind === "video" ? null : (
                      <div
                        key={i}
                        aria-hidden={i !== activeSlide}
                        style={
                          i === activeSlide && zoomOn
                            ? {
                                transform: `scale(${zoomScale})`,
                                transformOrigin: `${zoomPos.x}% ${zoomPos.y}%`,
                                transition: "transform 180ms ease-out",
                              }
                            : {
                                transform: "scale(1)",
                                transformOrigin: "50% 50%",
                                transition: "transform 220ms ease-out",
                              }
                        }
                        className={`absolute inset-0 transition-opacity duration-150 ${
                          i === activeSlide ? "opacity-100" : "opacity-0"
                        }`}
                      >
                        <ProductImage
                          src={s.url}
                          alt={i === activeSlide ? p.name : ""}
                          sizes="(max-width: 1024px) 100vw, 420px"
                          priority={i === 0}
                          overlay
                        />
                      </div>
                    )
                  )
                ) : (
                  active?.kind !== "video" && (
                    <div
                      style={
                        zoomOn
                          ? {
                              transform: `scale(${zoomScale})`,
                              transformOrigin: `${zoomPos.x}% ${zoomPos.y}%`,
                              transition: "transform 180ms ease-out",
                            }
                          : {
                              transform: "scale(1)",
                              transformOrigin: "50% 50%",
                              transition: "transform 220ms ease-out",
                            }
                      }
                      className="absolute inset-0"
                    >
                      <ProductImage
                        src={p.image}
                        alt={p.name}
                        sizes="(max-width: 1024px) 100vw, 420px"
                        priority
                        overlay
                      />
                    </div>
                  )
                )}

                {active?.kind === "video" && (
                  <video
                    key={active.url}
                    src={active.url}
                    poster={active.poster || undefined}
                    controls
                    playsInline
                    preload="metadata"
                    aria-label={active.alt || `${p.name} video`}
                    className="absolute inset-0 z-1 h-full w-full bg-black object-contain"
                  />
                )}

                {canZoom && (
                  <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-full bg-black/60 p-1 backdrop-blur">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoomStep((s) => Math.max(0, s - 1));
                      }}
                      disabled={zoomStep === 0}
                      aria-label="Zoom out"
                      className="grid h-7 w-7 place-items-center rounded-full text-white transition-colors hover:bg-white/15 disabled:opacity-40"
                    >
                      <MagnifyingGlassMinus size={14} weight="bold" />
                    </button>

                    <span className="min-w-[34px] text-center text-[11px] font-bold text-white">
                      {zoomScale}×
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoomStep((s) =>
                          Math.min(ZOOM_LEVELS.length - 1, s + 1)
                        );
                      }}
                      disabled={zoomStep === ZOOM_LEVELS.length - 1}
                      aria-label="Zoom in"
                      className="grid h-7 w-7 place-items-center rounded-full text-white transition-colors hover:bg-white/15 disabled:opacity-40"
                    >
                      <MagnifyingGlassPlus size={14} weight="bold" />
                    </button>
                  </div>
                )}

                <div
                  className="pointer-events-none absolute left-4 top-4 flex flex-col gap-2"
                  hidden={active?.kind === "video"}
                >
                  {off > 0 && (
                    <span className="rounded-full bg-leaf px-3 py-1.5 text-xs font-extrabold text-white">
                      {off}% off
                    </span>
                  )}

                  {p.isCustomisable && (
                    <span className="rounded-full bg-ink px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                      Customisable
                    </span>
                  )}
                </div>

                <span
                  className="pointer-events-none absolute bottom-4 right-4 flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1.5 text-[11px] font-bold text-ink backdrop-blur-sm"
                  hidden={active?.kind === "video"}
                >
                  <Cube size={13} weight="bold" />
                  Printed to order
                </span>

                {slides.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveSlide((i) => Math.max(0, i - 1));
                      }}
                      disabled={activeSlide === 0}
                      aria-label="Previous image"
                      className="absolute left-3 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-ink shadow-md backdrop-blur-sm transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <CaretLeft size={16} weight="bold" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveSlide((i) =>
                          Math.min(slides.length - 1, i + 1)
                        );
                      }}
                      disabled={activeSlide === slides.length - 1}
                      aria-label="Next image"
                      className="absolute right-3 top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-ink shadow-md backdrop-blur-sm transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <CaretRight size={16} weight="bold" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT — configurator */}
        <div className="px-5 pb-16 pt-2 lg:px-10 lg:pb-24 lg:pt-10">
          {p.categoryName && (
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-flame">
              {p.categoryName}
            </p>
          )}

          <h1 className="mt-2 font-display text-[clamp(1.9rem,3.4vw,2.9rem)] font-extrabold leading-[1.03] tracking-[-0.03em] text-ink">
            {p.name}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold text-ink-3">
            {p.sku && <span>SKU {p.sku}</span>}

            {(p.leadTimeDays != null || p.leadTimeLabel) && (
              <>
                <span className="h-3.5 w-px bg-line" />
                <span className="text-leaf">
                  {p.leadTimeDays == null
                    ? p.leadTimeLabel
                    : p.leadTimeDays === 0
                      ? "Dispatches in 48h"
                      : `Made in ${p.leadTimeDays} days`}
                </span>
              </>
            )}
          </div>

          {p.descriptionPoints?.[0]?.text?.trim() && (
            <p
              className="mt-3 whitespace-pre-line text-base leading-relaxed text-ink-2"
              style={
                p.descriptionPoints[0].color
                  ? { color: p.descriptionPoints[0].color }
                  : undefined
              }
            >
              {p.descriptionPoints[0].text}
            </p>
          )}

          {/* Price */}
          <div className="mt-7 flex flex-wrap items-baseline gap-3 border-t border-line pt-7">
            <span className="font-display text-[2.75rem] font-extrabold leading-none text-ink">
              {formatINR(unit)}
            </span>

            {off > 0 && (
              <span className="text-lg text-ink-4 line-through">
                {formatINR(p.compareAt)}
              </span>
            )}

            <span className="w-full text-xs text-ink-3">
              per unit
              {p.taxRate ? ` · +${p.taxRate}% tax` : " · inclusive of taxes"}
            </span>

            {tiered && (
              <span className="w-full text-xs font-semibold text-ink-3">
                Base price {formatINR(p.price)} · bulk rate shown for {qty}{" "}
                unit{qty === 1 ? "" : "s"}
              </span>
            )}
          </div>

          {/* Specs */}
          {Object.keys(p.specs || {}).length > 0 && (
            <div className="mt-7 border-t border-line pt-7">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-ink">
                Print specification
              </h2>

              <dl className="mt-4 grid gap-px overflow-hidden rounded-2xl border border-line bg-line grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
                {Object.entries(p.specs).map(([k, v]) => (
                  <div key={k} className="bg-shell px-4 py-3.5">
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-ink-4">
                      {k}
                    </dt>

                    <dd className="mt-1 text-sm font-bold text-ink">
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Options */}
          <span ref={optionsRef} className="block scroll-mt-28" />

          {optError && (
            <p
              role="alert"
              className="mb-4 mt-6 rounded-lg border border-flame bg-flame-lt px-3 py-2 text-sm font-bold text-flame"
            >
              {optError}
            </p>
          )}

          {(p.options || []).map((opt, i) => (
            <Section
              key={opt.id || opt.name}
              sectionRef={registerSection(opt.name)}
              n={String(i + 1).padStart(2, "0")}
              title={
                <>
                  {opt.name}
                  <span className="ml-1.5 text-xs font-bold text-flame">
                    *
                  </span>
                </>
              }
              value={selected[opt.name] || "Choose one"}
            >
              <div className="flex flex-wrap gap-2.5">
                {(opt.values || []).map((v) => {
                  const on = selected[opt.name] === v.value;

                  const dimParts = [v.length, v.width, v.height].filter(
                    (d) => d != null
                  );

                  const dims = dimParts.length
                    ? `${dimParts.join(" × ")} ${v.unit || "cm"}`
                    : "";

                  return (
                    <button
                      key={v.id || v.value}
                      onClick={() => {
                        setSelected((s) => ({ ...s, [opt.name]: v.value }));
                        setOptError("");
                      }}
                      aria-pressed={on}
                      title={dims ? `${v.value} · ${dims}` : v.value}
                      className={`group flex items-center gap-2.5 rounded-full border-2 py-1.5 pr-4 transition-all ${
                        opt.type === "COLOR" ? "pl-1.5" : "pl-4"
                      } ${
                        on
                          ? "border-ink bg-ink text-white"
                          : "border-line text-ink-2 hover:border-ink-5"
                      }`}
                    >
                      {opt.type === "COLOR" && (
                        <span
                          className="h-7 w-7 rounded-full ring-1 ring-inset ring-black/10"
                          style={{ backgroundColor: colorHex(v.value) }}
                        />
                      )}

                      <span className="flex flex-col items-start leading-tight">
                        <span className="text-sm font-bold">{v.value}</span>

                        {dims && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                            {dims}
                          </span>
                        )}
                      </span>

                      {v.priceDelta > 0 && (
                        <span className="text-xs font-semibold opacity-70">
                          +{formatINR(v.priceDelta)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </Section>
          ))}

          {/* Filament → Family → Color picker */}
          {hasFilaments && (
            <>
              <Section
                sectionRef={registerSection("filament")}
                n={String((p.options?.length || 0) + 1).padStart(2, "0")}
                title={
                  <>
                    Filament
                    <span className="ml-1.5 text-xs font-bold text-flame">
                      *
                    </span>
                  </>
                }
                value={selectedBaseType || "Choose one"}
              >
                <div className="flex flex-wrap gap-2.5">
                  {baseTypes.map((type) => {
                    const on = selectedBaseType === type;

                    return (
                      <button
                        key={type}
                        onClick={() => {
                          setSelectedBaseType(type);
                          setSelectedFamilyKey("");
                          setSelectedColorId("");
                          setSelectedSecondaryColorId("");
                          setOptError("");
                        }}
                        aria-pressed={on}
                        className={`rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-all ${
                          on
                            ? "border-ink bg-ink text-white"
                            : "border-line text-ink-2 hover:border-ink-5"
                        }`}
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>
              </Section>

              {selectedBaseType && (
                <Section
                  sectionRef={registerSection("color family")}
                  n={String((p.options?.length || 0) + 2).padStart(2, "0")}
                  title={
                    <>
                      Color family
                      <span className="ml-1.5 text-xs font-bold text-flame">
                        *
                      </span>
                    </>
                  }
                  value={selectedFamily?.name || "Choose one"}
                >
                  <div className="flex flex-wrap gap-2.5">
                    {familiesInBase.map((fam) => {
                      const on = selectedFamilyKey === fam.key;

                      return (
                        <button
                          key={fam.key}
                          onClick={() => {
                            setSelectedFamilyKey(fam.key);
                            setSelectedColorId("");
                            setSelectedSecondaryColorId("");
                            setOptError("");
                          }}
                          aria-pressed={on}
                          className={`rounded-xl border-2 px-4 py-2.5 text-sm font-bold uppercase tracking-wide transition-all ${
                            on
                              ? "border-ink bg-ink text-white"
                              : "border-line text-ink-2 hover:border-ink-5"
                          }`}
                        >
                          {fam.name}
                        </button>
                      );
                    })}
                  </div>
                </Section>
              )}

              {p.allowDualColor && selectedFamilyKey && (
                <Section
                  n={String((p.options?.length || 0) + 3).padStart(2, "0")}
                  title="Colour mode"
                  value={dualMode ? "Two colours" : "Single colour"}
                >
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {[
                      {
                        key: "SINGLE",
                        title: "Single colour",
                        sub: "Same colour for the entire product",
                      },
                      {
                        key: "DUAL",
                        title: "Two colours",
                        sub:
                          p.dualColorSurcharge > 0
                            ? `Different colours for selected parts · +${formatINR(
                                p.dualColorSurcharge
                              )}`
                            : "Different colours for selected parts",
                      },
                    ]
                      .filter(
                        (mode) =>
                          !(mode.key === "SINGLE" && p.lockDualColor)
                      )
                      .map((mode) => {
                      const on = colorMode === mode.key;

                      return (
                        <button
                          key={mode.key}
                          onClick={() => {
                            setColorMode(mode.key);

                            if (mode.key === "SINGLE") {
                              setSelectedSecondaryColorId("");
                            }

                            setOptError("");
                          }}
                          aria-pressed={on}
                          className={`flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition-all ${
                            on
                              ? "border-ink bg-canvas"
                              : "border-line hover:border-ink-5"
                          }`}
                        >
                          <span className="flex flex-1 flex-col">
                            <span className="text-sm font-extrabold text-ink">
                              {mode.title}
                            </span>

                            <span className="mt-1 text-xs text-ink-3">
                              {mode.sub}
                            </span>
                          </span>

                          {on && (
                            <Check
                              size={16}
                              weight="bold"
                              className="text-ink"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </Section>
              )}

              {/* Primary colour with admin-defined part name */}
              {selectedBaseType && selectedFamilyKey && (!p.lockDualColor || dualMode) && (
                <Section
                  sectionRef={registerSection(
                    dualMode ? "primary color" : "color"
                  )}
                  n={String(
                    (p.options?.length || 0) +
                      (p.allowDualColor && selectedFamilyKey ? 4 : 3)
                  ).padStart(2, "0")}
                  title={
  <>
    {dualMode ? "Primary colour" : "Colour"}

    {primaryPartName && (
      <span className="ml-1 text-sm font-semibold text-ink-3">
        ({primaryPartName})
      </span>
    )}

    <span className="ml-1.5 text-xs font-bold text-flame">
      *
    </span>
  </>
}
                  value={selectedColor ? selectedColor.name : "Choose one"}
                >
                  {primaryColorChoices.length === 0 ? (
                    <p className="text-sm text-ink-3">
                      {hasCombos
                        ? "No colours available for this product in this family."
                        : "No colors in this family yet."}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2.5">
                      {primaryColorChoices.map((c) => {
                        const on = selectedColorId === c.id;
                        const oos = c.stock <= 0;

                        return (
                          <button
                            key={`${c.filamentId}-${c.id}`}
                            onClick={() => {
                              if (oos) return;

                              setSelectedColorId(c.id);
                              setOptError("");
                            }}
                            disabled={oos}
                            aria-pressed={on}
                            title={
                              oos
                                ? `${c.name} — Out of stock`
                                : `${c.name}${
                                    c.finish ? ` · ${c.finish}` : ""
                                  } · Stock: ${c.stock}`
                            }
                            className={`group flex items-center gap-2.5 rounded-full border-2 py-1.5 pl-1.5 pr-4 transition-all ${
                              oos
                                ? "cursor-not-allowed border-line opacity-40"
                                : on
                                  ? "border-ink bg-ink text-white"
                                  : "border-line text-ink-2 hover:border-ink-5"
                            }`}
                          >
                            <SilkSwatch color={c} />

                            <span className="flex flex-col items-start leading-tight">
                              <span className="text-sm font-bold">
                                {c.name}
                              </span>

                              {c.finish && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                                  {c.finish}
                                </span>
                              )}
                            </span>

                            {c.priceDelta > 0 && (
                              <span className="text-xs font-semibold opacity-70">
                                +{formatINR(
                                  c.priceDelta *
                                    (selectedFamily?.name?.toLowerCase() === "pure"
                                      ? 1
                                      : sizeScale)
                                )}
                              </span>
                            )}

                            {oos && (
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-flame">
                                Out of stock
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Section>
              )}

              {/* Secondary colour with admin-defined part name */}
              {dualMode && selectedColorId && (
                <Section
                  sectionRef={registerSection("secondary color")}
                  n={String((p.options?.length || 0) + 5).padStart(2, "0")}
                 title={
  <>
    Secondary colour

    {secondaryPartName && (
      <span className="ml-1 text-sm font-semibold text-ink-3">
        ({secondaryPartName})
      </span>
    )}

    <span className="ml-1.5 text-xs font-bold text-flame">
      *
    </span>
  </>
}
                  value={
                    selectedSecondaryColor
                      ? selectedSecondaryColor.name
                      : "Choose one"
                  }
                >
                  {secondaryColorChoices.length === 0 ? (
                    <p className="text-sm text-ink-3">
                      No valid secondary colours for this primary. Try a
                      different primary colour.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2.5">
                      {secondaryColorChoices.map((c) => {
                        const on = selectedSecondaryColorId === c.id;
                        const isPrimary = selectedColorId === c.id;
                        const oos = c.stock <= 0 || isPrimary;

                        return (
                          <button
                            key={`sec-${c.filamentId}-${c.id}`}
                            onClick={() => {
                              if (oos) return;

                              setSelectedSecondaryColorId(c.id);
                              setOptError("");
                            }}
                            disabled={oos}
                            aria-pressed={on}
                            title={
                              isPrimary
                                ? `${c.name} is already the primary colour`
                                : c.stock <= 0
                                  ? `${c.name} — Out of stock`
                                  : `${c.name}${
                                      c.finish ? ` · ${c.finish}` : ""
                                    } · Stock: ${c.stock}`
                            }
                            className={`group flex items-center gap-2.5 rounded-full border-2 py-1.5 pl-1.5 pr-4 transition-all ${
                              oos
                                ? "cursor-not-allowed border-line opacity-40"
                                : on
                                  ? "border-ink bg-ink text-white"
                                  : "border-line text-ink-2 hover:border-ink-5"
                            }`}
                          >
                            <SilkSwatch color={c} />

                            <span className="flex flex-col items-start leading-tight">
                              <span className="text-sm font-bold">
                                {c.name}
                              </span>

                              {c.finish && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                                  {c.finish}
                                </span>
                              )}
                            </span>

                            {c.priceDelta > 0 && (
                              <span className="text-xs font-semibold opacity-70">
                                +{formatINR(
                                  c.priceDelta *
                                    (selectedFamily?.name?.toLowerCase() === "pure"
                                      ? 1
                                      : sizeScale)
                                )}
                              </span>
                            )}

                            {isPrimary && (
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-ink-4">
                                Primary
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Section>
              )}

              {/* Selected combination summary */}
              {dualMode && selectedColor && selectedSecondaryColor && (
                <div className="mt-6 flex items-center gap-3 rounded-2xl bg-canvas px-4 py-3">
                  <div className="flex -space-x-2">
                    <span className="relative z-10">
                      <SilkSwatch color={selectedColor} />
                    </span>

                    <span>
                      <SilkSwatch color={selectedSecondaryColor} />
                    </span>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-ink-4">
                      Selected combination
                    </p>

                    <p className="mt-0.5 truncate text-sm font-bold text-ink">
                      {selectedBaseType} ·{" "}
                      {primaryPartName
                        ? `${primaryPartName}: `
                        : ""}
                      {selectedColor.name} ·{" "}
                      {secondaryPartName
                        ? `${secondaryPartName}: `
                        : ""}
                      {selectedSecondaryColor.name}
                    </p>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Personalisation */}
          {p.isCustomisable && (
            <Section
              n={String(
                (p.options?.length || 0) +
                  (hasFilaments ? 4 : 1) +
                  (p.allowDualColor && selectedFamilyKey ? 1 : 0) +
                  (dualMode && selectedColorId ? 1 : 0)
              ).padStart(2, "0")}
              title="Personalise"
              value={
                customText || logoFile
                  ? [
                      customText && `“${customText}”`,
                      logoFile && logoFile.name,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "Optional"
              }
            >
              <p className="mb-4 text-sm text-ink-3">
                Request a custom note (e.g. a name) and/or upload a logo to be
                printed on this product. Both are optional — leave blank for a
                plain version.
              </p>

              <label className="mb-3 block text-sm font-bold text-ink">
                Custom note
                <input
                  type="text"
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  maxLength={80}
                  placeholder="Name, phrase or initials"
                  className="mt-1.5 block w-full rounded-xl border-2 border-line bg-shell px-4 py-3 text-sm font-semibold text-ink outline-none transition-colors placeholder:text-ink-4 focus:border-ink-5"
                />

                <span className="mt-1 block text-xs text-ink-4">
                  {customText.length}/80
                </span>
              </label>

              <label className="block text-sm font-bold text-ink">
                Logo image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml,.svg"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;

                    if (file && file.size > 5 * 1024 * 1024) {
                      setOptError("Logo file must be 5 MB or smaller");
                      return;
                    }

                    setOptError("");
                    setLogoFile(file);
                  }}
                  className="mt-1.5 block w-full text-sm text-ink file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-ink file:px-4 file:py-2 file:text-xs file:font-bold file:uppercase file:tracking-wider file:text-white hover:file:bg-ink-2"
                />

                <span className="mt-1 block text-xs text-ink-4">
                  PNG, JPG, WEBP or SVG · up to 5 MB
                </span>
              </label>

              {logoFile && (
                <div className="mt-3 flex items-center gap-3 rounded-xl bg-canvas px-3 py-2">
                  <span className="truncate text-sm font-semibold text-ink">
                    {logoFile.name}
                  </span>

                  <button
                    type="button"
                    onClick={() => setLogoFile(null)}
                    className="ml-auto text-xs font-bold uppercase tracking-wider text-ink-3 hover:text-flame"
                  >
                    Remove
                  </button>
                </div>
              )}

              {isUploadingLogo && (
                <p className="mt-3 text-xs font-semibold text-ink-3">
                  Uploading logo…
                </p>
              )}
            </Section>
          )}

          {/* Quantity + tiers */}
          <Section
            n={String(
              (p.options?.length || 0) +
                (hasFilaments ? 4 : 1) +
                (p.allowDualColor && selectedFamilyKey ? 1 : 0) +
                (dualMode && selectedColorId ? 1 : 0)
            ).padStart(2, "0")}
            title="How many?"
            value={`${qty} unit${qty > 1 ? "s" : ""}`}
          >
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center rounded-xl border-2 border-line">
                <button
                  onClick={() =>
                    setQty((n) => Math.max(p.minQty || 1, n - 1))
                  }
                  aria-label="Decrease quantity"
                  className="grid h-12 w-12 place-items-center text-ink-2 transition-colors hover:bg-canvas"
                >
                  <Minus size={16} weight="bold" />
                </button>

                <input
                  type="number"
                  value={qty}
                  onChange={(e) =>
                    setQty(
                      Math.max(
                        p.minQty || 1,
                        Math.min(99999, Number(e.target.value) || 1)
                      )
                    )
                  }
                  aria-label="Quantity"
                  className="no-spin h-12 w-20 border-x-2 border-line text-center font-display text-lg font-extrabold text-ink outline-none"
                />

                <button
                  onClick={() => setQty((n) => Math.min(99999, n + 1))}
                  aria-label="Increase quantity"
                  className="grid h-12 w-12 place-items-center text-ink-2 transition-colors hover:bg-canvas"
                >
                  <Plus size={16} weight="bold" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {[5, 10]
                  .filter(
                    (n) =>
                      n >= (p.minQty || 1) &&
                      !tiers.slice(1).some((t) => t.minQty === n)
                  )
                  .map((n) => {
                    const active = qty === n;

                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setQty(n)}
                        aria-label={`Set quantity to ${n}`}
                        aria-pressed={active}
                        className={`grid h-12 min-w-[3rem] place-items-center rounded-xl border-2 px-3 text-sm font-extrabold transition-colors ${
                          active
                            ? "border-flame bg-flame text-white"
                            : "border-line text-ink-2 hover:border-ink-5 hover:text-ink"
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}

                {tiers.length > 1 &&
                  tiers.slice(1).map((t, i, arr) => {
                    const isLast = i === arr.length - 1;

                    const active =
                      qty >= t.minQty &&
                      (isLast || qty < arr[i + 1].minQty);

                    return (
                      <button
                        key={t.minQty}
                        type="button"
                        onClick={() => setQty(t.minQty)}
                        aria-label={`Set quantity to ${t.minQty}`}
                        aria-pressed={active}
                        className={`grid h-12 min-w-[3rem] place-items-center rounded-xl border-2 px-3 text-sm font-extrabold transition-colors ${
                          active
                            ? "border-flame bg-flame text-white"
                            : "border-line text-ink-2 hover:border-ink-5 hover:text-ink"
                        }`}
                      >
                        {t.minQty}
                        {isLast ? "+" : ""}
                      </button>
                    );
                  })}
              </div>
            </div>

            {tiers.length > 1 && (
              <TierMeter
                tiers={tiers}
                tierIndex={tierIndex}
                nextTier={nextTier}
                qty={qty}
                unit={unit}
              />
            )}

            {p.descriptionPoints?.[1]?.text?.trim() && (
              <>
                {p.descriptionHeading?.trim() && (
                  <h3
                    className="mt-6 font-display text-lg font-extrabold tracking-tight text-ink"
                    style={
                      p.descriptionHeadingColor
                        ? { color: p.descriptionHeadingColor }
                        : undefined
                    }
                  >
                    {p.descriptionHeading}
                  </h3>
                )}

                <div
                  className={`${p.descriptionHeading?.trim() ? "mt-2" : "mt-5"} rounded-2xl border border-ink-4 p-5`}
                  style={
                    p.descriptionPoints[1].color
                      ? { borderColor: p.descriptionPoints[1].color }
                      : undefined
                  }
                >
                  <p
                    className="whitespace-pre-line text-base leading-relaxed text-ink-2"
                    style={
                      p.descriptionPoints[1].color
                        ? { color: p.descriptionPoints[1].color }
                        : undefined
                    }
                  >
                    {p.descriptionPoints[1].text}
                  </p>
                </div>
              </>
            )}

          </Section>

          {/* Bulk-order nudge */}
          {qty >= BULK_THRESHOLD && (
            <div className="mt-8 rounded-2xl border-2 border-neon bg-neon/10 p-5">
              <div className="flex items-start gap-3">
                <Stack
                  size={22}
                  weight="fill"
                  className="mt-0.5 shrink-0 text-neon"
                />

                <div>
                  <p className="font-display text-base font-extrabold text-ink">
                    Ordering {qty} or more?
                  </p>

                  <p className="mt-1 text-sm text-ink-2">
                    Get a bulk quote — slab pricing on {p.name}, a GST invoice,
                    negotiated freight and a lead time confirmed by the desk.
                  </p>
                </div>
              </div>

              <Link
                href={`/bulk?product=${p.slug || p.id}&qty=${qty}${bulkOptsParam}`}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-neon py-3.5 text-sm font-extrabold uppercase tracking-wide text-white transition-opacity hover:opacity-90"
              >
                Start bulk order
                <ArrowRight size={15} weight="bold" />
              </Link>
            </div>
          )}

          {/* Total + actions */}
          <div className="mt-9 rounded-2xl border-2 border-ink bg-ink p-5 text-white">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/50">
                  Order total
                </p>

                <p className="mt-1 font-display text-3xl font-extrabold">
                  {formatINR(lineTotal)}
                </p>

                <p className="mt-1 text-xs text-white/60">
                  {qty} × {formatINR(unit)}

                  {tiered && (
                    <span className="ml-2 font-bold text-gold">
                      bulk rate
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                onClick={handleAdd}
                disabled={isUploadingLogo}
                className="flex items-center justify-center gap-2 rounded-xl bg-gold py-4 text-sm font-extrabold uppercase tracking-wide text-ink transition-colors hover:bg-gold-dk disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isUploadingLogo ? (
                  "Uploading…"
                ) : added ? (
                  <>
                    <Check size={17} weight="bold" />
                    Added
                  </>
                ) : inCart ? (
                  <>
                    <Check size={17} weight="bold" />
                    Already added
                  </>
                ) : (
                  <>
                    <ShoppingCart size={17} />
                    Add to cart
                  </>
                )}
              </button>

              <button
                onClick={handleBuy}
                disabled={isUploadingLogo}
                className="flex items-center justify-center gap-2 rounded-xl bg-gold py-4 text-sm font-extrabold uppercase tracking-wide text-ink transition-colors hover:bg-gold-dk disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Lightning size={17} weight="fill" />
                Buy now
              </button>
            </div>
          </div>

          {/* Trust badges */}
          <div className="mt-6 rounded-2xl border border-line p-5">
            <div className="grid grid-cols-2 gap-2">
              {[
                { icon: Truck, label: "Dispatch: 2-4 days" },
                { icon: ShieldCheck, label: "Secure payment" },
              ].map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="flex flex-col items-center gap-1.5 text-center"
                >
                  <Icon size={17} className="text-ink-3" />

                  <span className="text-[11px] font-semibold text-ink-3">
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* About content is rendered inside the retail-price card (TierMeter). */}

          {/* Bulk */}
          {(p.bulkTiers || []).length > 0 && (
            <div className="mt-10 rounded-2xl bg-canvas p-6">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-ink">
                Buying for a business?
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-ink-2">
                The price drops with volume — tiers apply automatically in the
                cart, no code needed.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {tiers.slice(1).map((t, i, arr) => {
                  const isLast = i === arr.length - 1;
                  const active = i === tierIndex - 1;

                  return (
                    <button
                      key={t.minQty}
                      onClick={() => setQty(t.minQty)}
                      className={`rounded-xl border-2 p-3 text-left transition-all ${
                        active
                          ? "border-flame bg-flame-lt"
                          : "border-transparent bg-shell hover:border-ink-5"
                      }`}
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-4">
                        {isLast
                          ? `${t.minQty}+`
                          : `${t.minQty} – ${arr[i + 1].minQty - 1}`}
                      </p>

                      <p className="mt-0.5 font-display text-base font-extrabold text-flame">
                        {t.discountPercent}% off
                      </p>
                    </button>
                  );
                })}
              </div>

              <Link
                href={`/bulk?product=${p.slug || p.id}&qty=${qty}${bulkOptsParam}`}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gold px-5 py-3 text-sm font-extrabold uppercase tracking-wide text-ink transition-colors hover:bg-gold-dk"
              >
                Get a bulk quote
                <CaretRight size={14} weight="bold" />
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/95"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close lightbox"
            className="absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <XIcon size={20} weight="bold" />
          </button>

          {slides.length > 1 && (
            <span className="absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white">
              {lightboxSlide + 1} / {slides.length}
            </span>
          )}

          <div
            className="relative flex max-h-[90vh] max-w-[90vw] items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {slides[lightboxSlide]?.kind === "video" ? (
              <video
                src={slides[lightboxSlide].url}
                poster={slides[lightboxSlide].poster || undefined}
                controls
                playsInline
                className="max-h-[90vh] max-w-[90vw] rounded-xl"
              />
            ) : (
              <img
                src={slides[lightboxSlide]?.url}
                alt={p.name}
                className="max-h-[90vh] max-w-[90vw] rounded-xl object-contain"
              />
            )}
          </div>

          {slides.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setLightboxSlide((i) => Math.max(0, i - 1)); }}
                disabled={lightboxSlide === 0}
                aria-label="Previous image"
                className="absolute left-4 top-1/2 -translate-y-1/2 grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-30"
              >
                <CaretLeft size={20} weight="bold" />
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setLightboxSlide((i) => Math.min(slides.length - 1, i + 1)); }}
                disabled={lightboxSlide === slides.length - 1}
                aria-label="Next image"
                className="absolute right-16 top-1/2 -translate-y-1/2 grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-30"
              >
                <CaretRight size={20} weight="bold" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TierMeter({ tiers, tierIndex, nextTier, qty, unit }) {
  const fill = useRef(null);

  const pct = useMemo(() => {
    const slice = 100 / tiers.length;
    const base = tierIndex * slice;

    if (!nextTier) return 100;

    const from = tiers[tierIndex].minQty;
    const span = nextTier.minQty - from;

    return base + Math.min(1, (qty - from) / span) * slice;
  }, [tiers, tierIndex, nextTier, qty]);

  useGSAP(
    () => {
      gsap.to(fill.current, {
        width: `${pct}%`,
        duration: prefersReducedMotion() ? 0 : 0.5,
        ease: "expo.out",
      });
    },
    { dependencies: [pct] }
  );

  return (
    <div className="mt-6 rounded-2xl border border-line p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-bold text-ink">
          {tierIndex === 0 ? "Retail price" : `Bulk tier ${tierIndex}`} —{" "}
          <span className="text-flame">{formatINR(unit)}/unit</span>
        </p>

        {nextTier ? (
          <p className="text-xs font-semibold text-ink-3">
            {nextTier.minQty - qty} more → {formatINR(nextTier.price)}
          </p>
        ) : (
          <p className="text-xs font-bold text-leaf">Best rate unlocked</p>
        )}
      </div>

      <div className="relative h-2 overflow-hidden rounded-full bg-canvas">
        <div
          ref={fill}
          className="h-full rounded-full bg-gradient-to-r from-gold to-flame"
          style={{ width: "0%" }}
        />
      </div>

      <div className="mt-3 flex justify-between">
        {tiers.map((t, i) => (
          <div
            key={t.minQty}
            className={`text-center ${
              i === tierIndex ? "text-flame" : "text-ink-4"
            }`}
          >
            <p className="text-[11px] font-extrabold">
              {t.minQty}
              {i === tiers.length - 1 ? "+" : ""}
            </p>

            <p className="text-[10px] font-semibold">
              {formatINR(t.price)}
            </p>
          </div>
        ))}
      </div>

    </div>
  );
}

function DescriptionBlock({
  heading,
  headingColor,
  descriptionPoints,
  description,
  descriptionColor,
}) {
  const points = (descriptionPoints || []).filter((p) => p?.text?.trim());

  if (points.length === 0 && !description) return null;

  const showHeading = points.length >= 2;
  const title = heading?.trim() || "Description";

  const firstPointColor = points.find((p) => p?.color)?.color;
  const textColor = descriptionColor || firstPointColor || headingColor;

  return (
    <div className="mt-4">
      {/* {showHeading && (
        <h2
          className="mb-3 font-display text-lg font-extrabold tracking-tight text-ink"
          style={headingColor ? { color: headingColor } : undefined}
        >
          {title}
        </h2>
      )} */}

      <div
        className="rounded-2xl border border-ink-4 p-5"
        style={textColor ? { borderColor: textColor } : undefined}
      >
        {points.length > 0 ? (
          <div className="space-y-2">
            {points.map((point, i) => (
              <p
                key={i}
                className="whitespace-pre-line text-base font-semibold leading-relaxed text-ink-2"
                style={point.color ? { color: point.color } : undefined}
              >
                {point.text}
              </p>
            ))}
          </div>
        ) : (
          <p
            className="whitespace-pre-line text-base font-semibold leading-relaxed text-ink-2"
            style={descriptionColor ? { color: descriptionColor } : undefined}
          >
            {description}
          </p>
        )}
      </div>
    </div>
  );
}

function Section({ title, value, children, sectionRef }) {
  return (
    <section
      ref={sectionRef}
      className="mt-9 scroll-mt-28 border-t border-line pt-7"
    >
      <div className="mb-4 flex items-baseline gap-3">
        <h2 className="font-display text-lg font-extrabold tracking-tight text-ink">
          {title}
        </h2>

        {value && (
          <span className="ml-auto truncate text-sm font-semibold text-ink-3">
            {value}
          </span>
        )}
      </div>

      {children}
    </section>
  );
}
