import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import {
  db,
  MarketProductStatus,
} from "@schoolos/database";
import { assertActiveClassAndArmScope } from "../../common/validation/academic-scope.validator.js";
import {
  CreateCategoryDto,
  UpdateCategoryDto,
  CreateProductDto,
  UpdateProductDto,
  CreateProductVariantDto,
  QueryMarketCatalogDto,
} from "../dto/market.dto.js";

@Injectable()
export class MarketCatalogService {
  private generateSlug(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  // -------------------------------------------------------------
  // CATEGORIES
  // -------------------------------------------------------------

  async createCategory(tenantId: string, schoolId: string, dto: CreateCategoryDto) {
    const code = dto.code || this.generateSlug(dto.name);

    const existing = await db.marketCategory.findFirst({
      where: { tenantId, schoolId, code },
    });
    if (existing) {
      throw new ConflictException(`A category with code '${code}' already exists in this school.`);
    }

    return db.marketCategory.create({
      data: {
        tenantId,
        schoolId,
        name: dto.name,
        code,
        description: dto.description || null,
        displayOrder: dto.displayOrder ?? 0,
        isActive: true,
      },
    });
  }

  async updateCategory(tenantId: string, schoolId: string, categoryId: string, dto: UpdateCategoryDto) {
    const category = await db.marketCategory.findFirst({
      where: { id: categoryId, tenantId, schoolId },
    });
    if (!category) {
      throw new NotFoundException("Category not found.");
    }

    let code = category.code;
    if (dto.code && dto.code !== category.code) {
      code = dto.code;
      const existing = await db.marketCategory.findFirst({
        where: { tenantId, schoolId, code, NOT: { id: categoryId } },
      });
      if (existing) {
        throw new ConflictException(`Category code '${code}' already in use.`);
      }
    }

    return db.marketCategory.update({
      where: { id: categoryId },
      data: {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.code ? { code } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async getCategories(tenantId: string, schoolId: string, onlyActive = true) {
    return db.marketCategory.findMany({
      where: {
        tenantId,
        schoolId,
        ...(onlyActive ? { isActive: true } : {}),
      },
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
    });
  }

  // -------------------------------------------------------------
  // PRODUCTS & VARIANTS
  // -------------------------------------------------------------

  async createProduct(tenantId: string, schoolId: string, dto: CreateProductDto) {
    const category = await db.marketCategory.findFirst({
      where: { id: dto.categoryId, tenantId, schoolId },
    });
    if (!category) {
      throw new NotFoundException("Target category not found in this school.");
    }

    const slug = this.generateSlug(dto.title);
    const existing = await db.marketProduct.findFirst({
      where: { tenantId, schoolId, slug },
    });
    if (existing) {
      throw new ConflictException(`A product with slug '${slug}' already exists in this school.`);
    }

    if (dto.targetClassId) {
      await assertActiveClassAndArmScope({ tenantId, schoolId, classId: dto.targetClassId });
    }

    return db.$transaction(async (tx) => {
      const product = await tx.marketProduct.create({
        data: {
          tenantId,
          schoolId,
          categoryId: dto.categoryId,
          title: dto.title,
          slug,
          description: dto.description || null,
          basePrice: dto.basePrice,
          status: dto.status || MarketProductStatus.DRAFT,
          targetClassId: dto.targetClassId || null,
          tags: dto.tags || [],
        },
      });

      // Handle variants or create default base inventory
      if (dto.variants && dto.variants.length > 0) {
        for (const v of dto.variants) {
          const variant = await tx.marketProductVariant.create({
            data: {
              tenantId,
              schoolId,
              productId: product.id,
              sku: v.sku,
              name: v.name,
              priceOverride: v.priceOverride ?? null,
              isDefault: v.isDefault ?? false,
              isActive: true,
            },
          });

          await tx.marketInventory.create({
            data: {
              tenantId,
              schoolId,
              productId: product.id,
              variantId: variant.id,
              quantityOnHand: v.initialStock ?? 0,
              quantityReserved: 0,
              reorderThreshold: 5,
              lastRestockedAt: (v.initialStock ?? 0) > 0 ? new Date() : null,
            },
          });
        }
      } else {
        // Base product inventory (variantId = null)
        await tx.marketInventory.create({
          data: {
            tenantId,
            schoolId,
            productId: product.id,
            variantId: null,
            quantityOnHand: dto.initialStock ?? 0,
            quantityReserved: 0,
            reorderThreshold: 5,
            lastRestockedAt: (dto.initialStock ?? 0) > 0 ? new Date() : null,
          },
        });
      }

      return tx.marketProduct.findUnique({
        where: { id: product.id },
        include: {
          category: true,
          variants: true,
          inventory: true,
        },
      });
    });
  }

  async updateProduct(tenantId: string, schoolId: string, productId: string, dto: UpdateProductDto) {
    const product = await db.marketProduct.findFirst({
      where: { id: productId, tenantId, schoolId },
    });
    if (!product) {
      throw new NotFoundException("Product not found.");
    }

    if (dto.categoryId) {
      const cat = await db.marketCategory.findFirst({
        where: { id: dto.categoryId, tenantId, schoolId },
      });
      if (!cat) throw new NotFoundException("Category not found in this school.");
    }

    let slug = product.slug;
    if (dto.title && dto.title !== product.title) {
      slug = this.generateSlug(dto.title);
      const existing = await db.marketProduct.findFirst({
        where: { tenantId, schoolId, slug, NOT: { id: productId } },
      });
      if (existing) throw new ConflictException(`Slug '${slug}' already in use.`);
    }

    if (dto.targetClassId) {
      await assertActiveClassAndArmScope({ tenantId, schoolId, classId: dto.targetClassId });
    }

    return db.marketProduct.update({
      where: { id: productId },
      data: {
        ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
        ...(dto.title ? { title: dto.title, slug } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.basePrice !== undefined ? { basePrice: dto.basePrice } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.targetClassId !== undefined ? { targetClassId: dto.targetClassId } : {}),
        ...(dto.tags ? { tags: dto.tags } : {}),
      },
      include: {
        category: true,
        variants: true,
        inventory: true,
      },
    });
  }

  async addProductVariant(tenantId: string, schoolId: string, productId: string, dto: CreateProductVariantDto) {
    const product = await db.marketProduct.findFirst({
      where: { id: productId, tenantId, schoolId },
    });
    if (!product) throw new NotFoundException("Product not found.");

    const existingSku = await db.marketProductVariant.findFirst({
      where: { tenantId, schoolId, sku: dto.sku },
    });
    if (existingSku) throw new ConflictException(`SKU '${dto.sku}' already exists in this school.`);

    return db.$transaction(async (tx) => {
      const variant = await tx.marketProductVariant.create({
        data: {
          tenantId,
          schoolId,
          productId,
          sku: dto.sku,
          name: dto.name,
          priceOverride: dto.priceOverride ?? null,
          isDefault: dto.isDefault ?? false,
          isActive: true,
        },
      });

      await tx.marketInventory.create({
        data: {
          tenantId,
          schoolId,
          productId,
          variantId: variant.id,
          quantityOnHand: dto.initialStock ?? 0,
          quantityReserved: 0,
          reorderThreshold: 5,
          lastRestockedAt: (dto.initialStock ?? 0) > 0 ? new Date() : null,
        },
      });

      return variant;
    });
  }

  async getProductById(tenantId: string, schoolId: string, productId: string) {
    const product = await db.marketProduct.findFirst({
      where: { id: productId, tenantId, schoolId },
      include: {
        category: true,
        variants: { where: { isActive: true } },
        inventory: true,
      },
    });
    if (!product) throw new NotFoundException("Product not found.");

    const inventories = product.inventory || [];
    const totalQoh = inventories.reduce((sum: number, inv: any) => sum + inv.quantityOnHand, 0);
    const totalReserved = inventories.reduce((sum: number, inv: any) => sum + inv.quantityReserved, 0);
    const totalAvailable = Math.max(0, totalQoh - totalReserved);

    const variants = (product.variants || []).map((v) => {
      const inv = inventories.find((i) => i.variantId === v.id);
      const qoh = inv?.quantityOnHand ?? 0;
      const res = inv?.quantityReserved ?? 0;
      const avail = Math.max(0, qoh - res);
      return {
        ...v,
        quantityOnHand: qoh,
        quantityReserved: res,
        stockOnHand: qoh,
        availableStock: avail,
      };
    });

    return {
      ...product,
      variants,
      totalQuantityOnHand: totalQoh,
      totalQuantityReserved: totalReserved,
      totalStockOnHand: totalQoh,
      availableStock: totalAvailable,
      inStock: totalAvailable > 0,
    };
  }

  // -------------------------------------------------------------
  // CATALOG QUERY (ADMIN vs GUARDIAN/STUDENT)
  // -------------------------------------------------------------

  async queryCatalog(
    tenantId: string,
    schoolId: string,
    dto: QueryMarketCatalogDto,
    options: { publishedOnly?: boolean; targetClassId?: string | null } = {}
  ) {
    const page = dto.page || 1;
    const limit = dto.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {
      tenantId,
      schoolId,
    };

    if (options.publishedOnly) {
      where.status = MarketProductStatus.PUBLISHED;
    }

    if (dto.categoryId) {
      where.categoryId = dto.categoryId;
    }

    if (dto.search && dto.search.trim().length > 0) {
      const term = dto.search.trim();
      where.OR = [
        { title: { contains: term, mode: "insensitive" } },
        { description: { contains: term, mode: "insensitive" } },
      ];
    }

    // Class / Grade level targeting
    const classId = dto.classId || options.targetClassId;
    if (classId) {
      where.OR = [
        { targetClassId: null },
        { targetClassId: classId },
      ];
    }

    const [total, products] = await Promise.all([
      db.marketProduct.count({ where }),
      db.marketProduct.findMany({
        where,
        include: {
          category: true,
          variants: { where: { isActive: true } },
          inventory: true,
        },
        orderBy: [{ title: "asc" }],
        skip,
        take: limit,
      }),
    ]);

    // Compute effective stock on hand and available units
    const items = products.map((p) => {
      const inventories = p.inventory || [];
      const totalQoh = inventories.reduce((sum: number, inv: any) => sum + inv.quantityOnHand, 0);
      const totalReserved = inventories.reduce((sum: number, inv: any) => sum + inv.quantityReserved, 0);
      const totalAvailable = Math.max(0, totalQoh - totalReserved);

      return {
        ...p,
        totalQuantityOnHand: totalQoh,
        totalQuantityReserved: totalReserved,
        availableStock: totalAvailable,
        inStock: totalAvailable > 0,
      };
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
